"""FLARE MVP 1 — federated learning engine.

One Global server + four hospital clients, all in-process (no Ray: it alone costs ~10 s to boot and
the whole demo has 2 minutes). Aggregation, differential privacy and the secure-aggregation crypto
are Flower's own code; only the message transport is skipped.

Data: NoduleMNIST3D — real lung-nodule CT crops from LIDC-IDRI, 28³ voxels, benign vs malignant.
"""

from __future__ import annotations

import os
import time
from dataclasses import dataclass, field
from pathlib import Path

import numpy as np
import torch
import torch.nn as nn
import torch.nn.functional as F
from flwr.common import Code, FitRes, Status, ndarrays_to_parameters, parameters_to_ndarrays
from flwr.common.secure_aggregation.crypto.symmetric_encryption import generate_shared_key
from flwr.common.secure_aggregation.quantization import dequantize, quantize
from flwr.common.secure_aggregation.secaggplus_utils import pseudo_rand_gen
from flwr.server.strategy import FedAvg, FedProx
from flwr.supercore.differential_privacy import add_gaussian_noise_to_params, compute_clip_model_update
from flwr.supercore.primitives.asymmetric import generate_key_pairs

torch.set_num_threads(os.cpu_count() or 4)

HERE = Path(__file__).parent
CACHE = HERE / ".cache"
SEED = 7

# Deliberately uneven: Pune is a small hospital, Delhi a big one, and the case mix differs.
# size = training scans, mal = share of them that are malignant.
HOSPITALS = {
    "pune": {"name": "Pune", "size": 90, "mal": 0.45},
    "mumbai": {"name": "Mumbai", "size": 380, "mal": 0.22},
    "delhi": {"name": "Delhi", "size": 500, "mal": 0.18},
    "chennai": {"name": "Chennai", "size": 160, "mal": 0.35},
}
ENTITIES = ["global", *HOSPITALS]

LR = 5e-3
BASELINE_EPOCHS = 12
LOCAL_EPOCHS = 1
ROUNDS = 10
PERSONALISE_EPOCHS = 1
# Display pacing only: a step that finishes faster than this waits, so the audience can follow it.
# Every time shown on screen is the real compute time. ponytail: set 0 outside presentations.
PACE_HOSPITAL_S = 0.2
PACE_GLOBAL_S = 0.25


# ---------------------------------------------------------------------------- data


def load_data():
    from medmnist import NoduleMNIST3D

    CACHE.mkdir(exist_ok=True)
    out = {}
    for split in ("train", "test"):
        ds = NoduleMNIST3D(split=split, download=True, root=str(CACHE), size=28)
        out[split] = (ds.imgs.astype(np.float32) / 255.0, ds.labels.reshape(-1).astype(np.int64))
    return out


def split_hospitals(x, y):
    """Carve the training set into four uneven, differently-skewed hospitals (non-IID)."""
    rng = np.random.default_rng(SEED)
    mal = list(rng.permutation(np.flatnonzero(y == 1)))
    ben = list(rng.permutation(np.flatnonzero(y == 0)))
    parts = {}
    for h, cfg in HOSPITALS.items():
        m = round(cfg["size"] * cfg["mal"])
        idx = [mal.pop() for _ in range(m)] + [ben.pop() for _ in range(cfg["size"] - m)]
        parts[h] = (x[idx], y[idx])
    return parts


# ---------------------------------------------------------------------------- model


class Net(nn.Module):
    """Small 3D CNN (~20k parameters). Input is averaged down to 14³ first: 10× faster than full
    28³ and, measured, more accurate on this data. GroupNorm, not BatchNorm: BN stats don't average."""

    def __init__(self):
        super().__init__()
        c = [1, 8, 16, 32]
        self.blocks = nn.ModuleList(
            nn.Sequential(nn.Conv3d(c[i], c[i + 1], 3, padding=1), nn.GroupNorm(8, c[i + 1]), nn.ReLU())
            for i in range(3)
        )
        self.head = nn.Linear(c[-1], 2)

    def forward(self, x):
        x = F.avg_pool3d(x, 2)
        for i, b in enumerate(self.blocks):
            x = b(x)
            x = F.max_pool3d(x, 2) if i < 2 else x.mean(dim=(2, 3, 4))
        return self.head(x)


def get_weights(net: nn.Module) -> list[np.ndarray]:
    return [v.detach().cpu().numpy().copy() for v in net.state_dict().values()]


def set_weights(net: nn.Module, ws: list[np.ndarray]) -> nn.Module:
    keys = net.state_dict().keys()
    net.load_state_dict({k: torch.tensor(w) for k, w in zip(keys, ws)})
    return net


def init_weights() -> list[np.ndarray]:
    torch.manual_seed(SEED)
    return get_weights(Net())


def train(ws, x, y, epochs, prox_mu=0.0, stats=None):
    """Local training. prox_mu > 0 adds FedProx's proximal term mu/2·||w − w_global||²."""
    net = set_weights(Net(), ws)
    anchor = [p.detach().clone() for p in net.parameters()]
    opt = torch.optim.Adam(net.parameters(), lr=LR)
    # imbalanced classes: weight the loss so "always benign" isn't a free win
    counts = np.bincount(y, minlength=2) + 1
    loss_w = torch.tensor(len(y) / (2 * counts), dtype=torch.float32)
    X, Y = torch.from_numpy(x).unsqueeze(1), torch.from_numpy(y)
    g = torch.Generator().manual_seed(SEED)
    net.train()
    seen, total = 0, 0.0
    for _ in range(epochs):
        for idx in torch.randperm(len(Y), generator=g).split(32):
            xb = X[idx]
            # cheap augmentation: random flips along each axis
            for d in (2, 3, 4):
                if torch.rand(1, generator=g) < 0.5:
                    xb = xb.flip(d)
            loss = F.cross_entropy(net(xb), Y[idx], weight=loss_w)
            if prox_mu:
                loss = loss + prox_mu / 2 * sum(((p - a) ** 2).sum() for p, a in zip(net.parameters(), anchor))
            opt.zero_grad()
            loss.backward()
            opt.step()
            seen, total = seen + len(idx), total + loss.item() * len(idx)
    if stats is not None:
        stats["loss"] = total / max(seen, 1)
    return get_weights(net)


@torch.no_grad()
def predict(ws, x) -> np.ndarray:
    """Probability of malignant for each volume in x (N, 28, 28, 28)."""
    net = set_weights(Net(), ws).eval()
    return torch.softmax(net(torch.from_numpy(x).unsqueeze(1)), 1)[:, 1].numpy()


def auc(p: np.ndarray, y: np.ndarray) -> float:
    """ROC AUC via the rank-sum identity (no sklearn)."""
    ranks = np.empty(len(p))
    ranks[np.argsort(p)] = np.arange(1, len(p) + 1)
    pos = y == 1
    n1, n0 = pos.sum(), (~pos).sum()
    return float((ranks[pos].sum() - n1 * (n1 + 1) / 2) / (n1 * n0))


def evaluate(ws, x, y) -> dict:
    p = predict(ws, x)
    hit = (p >= 0.5) == (y == 1)
    return {
        "auc": round(auc(p, y), 3),
        "accuracy": round(float(hit.mean()), 3),
        "sensitivity": round(float(hit[y == 1].mean()), 3),
        "specificity": round(float(hit[y == 0].mean()), 3),
    }


# ---------------------------------------------------------------------------- secure aggregation

MOD = 1 << 31
QRANGE = 1 << 16
CLIP = 0.5


def secure_weighted_mean(updates: list[list[np.ndarray]], ns: list[int]) -> list[np.ndarray]:
    """SecAgg core: pairwise-masked sum. The server only ever holds masked vectors; the masks
    cancel in the sum, so it learns Σ n_k·Δ_k and nothing about any single hospital.

    ponytail: no dropout recovery (Shamir shares) — all four hospitals always answer here.
    """
    shapes = [u.shape for u in updates[0]]
    keys = [generate_key_pairs() for _ in updates]
    masked = []
    for i, (u, n) in enumerate(zip(updates, ns)):
        q = [a.astype(np.int64) * n for a in quantize(u, CLIP, QRANGE)]
        for j in range(len(updates)):
            if i == j:
                continue
            seed = generate_shared_key(keys[i][0], keys[j][1])[:32]
            mask = pseudo_rand_gen(seed, MOD, shapes)
            sign = 1 if i < j else -1
            q = [a + sign * m for a, m in zip(q, mask)]
        masked.append([a % MOD for a in q])
    # ---- server side: sees only `masked`
    total = [sum(m[k] for m in masked) % MOD for k in range(len(shapes))]
    mean_q = [t / sum(ns) for t in total]
    return dequantize(mean_q, CLIP, QRANGE)


# ---------------------------------------------------------------------------- federation


@dataclass
class Options:
    strategy: str = "fedavg"  # fedavg | fedprox
    prox_mu: float = 0.01
    secagg: bool = False
    dp: bool = False
    dp_clip: float = 1.0
    dp_noise: float = 0.05
    rounds: int = ROUNDS


@dataclass
class Federation:
    data: dict
    parts: dict
    baseline: dict = field(default_factory=dict)  # entity -> weights
    models: dict = field(default_factory=dict)
    history: list = field(default_factory=list)  # per-round metrics
    phase: str = "baseline"  # baseline | training | trained
    round: int = 0
    paced_s: float = 0.0
    events: list = field(default_factory=list)  # activity log: {t (epoch ms), who, msg}
    status: dict = field(default_factory=dict)  # entity -> what it is doing right now
    stats: dict = field(default_factory=dict)  # entity -> running counters for the cards

    @classmethod
    def boot(cls) -> "Federation":
        data = load_data()
        fed = cls(data=data, parts=split_hospitals(*data["train"]))
        n = len(init_weights())
        cached = CACHE / "baseline.npz"  # delete it after changing Net, HOSPITALS or BASELINE_EPOCHS
        if cached.exists():
            z = np.load(cached)
            fed.baseline = {e: [z[f"{e}_{i}"] for i in range(n)] for e in ENTITIES}
        else:
            w0 = init_weights()
            fed.baseline["global"] = w0  # no data of its own — untrained
            for h, (x, y) in fed.parts.items():
                fed.baseline[h] = train(w0, x, y, BASELINE_EPOCHS)
            np.savez(cached, **{f"{e}_{i}": w for e in ENTITIES for i, w in enumerate(fed.baseline[e])})
        fed.reset()
        return fed

    def reset(self):
        self.models = {e: [w.copy() for w in ws] for e, ws in self.baseline.items()}
        self.history, self.phase, self.round, self.events = [], "baseline", 0, []
        self.status = {e: "idle" for e in ENTITIES}
        self.stats = {e: {} for e in ENTITIES}

    def log(self, who: str, msg: str, status: str | None = None):
        self.events.append({"t": int(time.time() * 1000), "who": who, "msg": msg})
        if status:
            self.status[who] = status

    def pace(self, t0: float, s: float):
        wait = max(0.0, s - (time.perf_counter() - t0))
        self.paced_s += wait  # tracked so the log never passes pacing off as compute
        time.sleep(wait)

    def metrics(self) -> dict:
        x, y = self.data["test"]
        return {e: evaluate(self.models[e], x, y) for e in ENTITIES}

    def train(self, opt: Options, on_round=None):
        """Run opt.rounds of federated training, then personalise each hospital."""
        self.phase, self.round, self.history, self.events = "training", 0, [], []
        np.random.seed(SEED)  # SecAgg's stochastic rounding + DP noise: same options → same demo
        strat = FedProx(proximal_mu=opt.prox_mu) if opt.strategy == "fedprox" else FedAvg()
        name = "FedProx" if opt.strategy == "fedprox" else "FedAvg"
        mu = opt.prox_mu if opt.strategy == "fedprox" else 0.0
        g = self.models["global"]
        kb = sum(w.nbytes for w in g) / 1024
        x_test, y_test = self.data["test"]
        for e in ENTITIES:
            self.stats[e] = {"updates": 0, "kb": 0.0, "compute_ms": 0.0}
        t_start = time.perf_counter()
        self.paced_s = 0.0
        extras = (" · SecAgg" if opt.secagg else "") + (" · DP" if opt.dp else "")
        self.log("global", f"Federation started · {opt.rounds} rounds · {name}{extras}")

        for r in range(1, opt.rounds + 1):
            t_round = time.perf_counter()
            self.round = r
            self.log("global", f"Round {r} · global model v{r - 1} sent to 4 hospitals ({kb:.0f} KB each)", "broadcasting")
            self.pace(t_round, PACE_GLOBAL_S / 2)
            self.status["global"] = "collecting"
            local, ns = [], []
            for h, (x, y) in self.parts.items():
                t0 = time.perf_counter()
                self.status[h] = "training"
                s: dict = {}
                w = train(g, x, y, LOCAL_EPOCHS, prox_mu=mu, stats=s)
                if opt.dp:  # client-side clipping of the update (Flower's fixedclipping_mod math)
                    compute_clip_model_update(w, g, opt.dp_clip)
                ms = (time.perf_counter() - t0) * 1000
                st = self.stats[h]
                st.update(task_ms=round(ms), loss=round(s["loss"], 3), updates=st["updates"] + 1, kb=st["kb"] + kb)
                st["compute_ms"] += ms
                how = ("masked " if opt.secagg else "") + ("clipped " if opt.dp else "")
                self.log(h, f"Trained on {len(y)} local scans · {ms:.0f} ms · loss {s['loss']:.3f}")
                self.log(h, f"Sent {how}weight update · {kb:.0f} KB · 0 scans shared", "uploading")
                local.append(w)
                ns.append(len(y))
                self.pace(t0, PACE_HOSPITAL_S)

            t0 = time.perf_counter()
            self.status["global"] = "aggregating"
            if opt.secagg:
                delta = secure_weighted_mean([[a - b for a, b in zip(w, g)] for w in local], ns)
                g = [b + d.astype(np.float32) for b, d in zip(g, delta)]
            else:
                fit = [(None, FitRes(Status(Code.OK, ""), ndarrays_to_parameters(w), n, {})) for w, n in zip(local, ns)]
                params, _ = strat.aggregate_fit(r, fit, [])
                g = parameters_to_ndarrays(params)

            if opt.dp:  # server adds Gaussian noise scaled to the clip (central DP)
                g = parameters_to_ndarrays(
                    add_gaussian_noise_to_params(ndarrays_to_parameters(g), opt.dp_noise, opt.dp_clip, len(ns))
                )
                g = [w.astype(np.float32) for w in g]
            agg_ms = (time.perf_counter() - t0) * 1000
            how = ("SecAgg masks cancelled · " if opt.secagg else "") + name
            self.log("global", f"{how} over 4 updates (Σ {sum(ns)} scans) · {agg_ms:.0f} ms" + (" · DP noise added" if opt.dp else ""))
            for h in self.parts:
                self.status[h] = "idle"

            self.models["global"] = g
            t1 = time.perf_counter()
            m = evaluate(g, x_test, y_test)
            ev_ms = (time.perf_counter() - t1) * 1000
            gs = self.stats["global"]
            gs.update(task_ms=round(agg_ms), eval_ms=round(ev_ms), updates=gs["updates"] + 4, kb=gs["kb"] + 4 * kb)
            gs["compute_ms"] += agg_ms + ev_ms
            self.log("global", f"Model v{r} ready · AUC {m['auc']:.3f} on {len(y_test)} test scans · eval {ev_ms:.0f} ms", "evaluating")
            self.pace(t0, PACE_GLOBAL_S)
            self.status["global"] = "idle"
            row = {"round": r, "seconds": round(time.perf_counter() - t_round, 2), **m}
            self.history.append(row)
            if on_round:
                on_round(row)

        # personalised FL: each hospital starts from the global model and adapts to its own scans
        for h, (x, y) in self.parts.items():
            t0 = time.perf_counter()
            self.status[h] = "personalising"
            self.models[h] = train(g, x, y, PERSONALISE_EPOCHS)
            ms = (time.perf_counter() - t0) * 1000
            self.stats[h]["compute_ms"] += ms
            self.log(h, f"Personalised global v{opt.rounds} on its own {len(y)} scans · {ms:.0f} ms", "idle")
            self.pace(t0, PACE_HOSPITAL_S)
        wall = time.perf_counter() - t_start
        self.log(
            "global",
            f"Federation complete · {opt.rounds} rounds · {wall - self.paced_s:.1f} s compute"
            f" + {self.paced_s:.1f} s presentation pacing",
        )
        self.phase = "trained"


# ---------------------------------------------------------------------------- self-check

if __name__ == "__main__":
    PACE_HOSPITAL_S = PACE_GLOBAL_S = 0
    t = time.perf_counter()
    fed = Federation.boot()
    print(f"boot {time.perf_counter() - t:.1f}s  sizes", {h: len(p[1]) for h, p in fed.parts.items()})
    before = fed.metrics()
    for opt in (Options(), Options(strategy="fedprox", secagg=True, dp=True)):
        fed.reset()
        t = time.perf_counter()
        fed.train(opt, on_round=lambda r: print("  round", r))
        after = fed.metrics()
        print(f"{opt}\n  train {time.perf_counter() - t:.1f}s")
        for e in ENTITIES:
            print(f"  {e:8} AUC {before[e]['auc']:.3f} -> {after[e]['auc']:.3f}   acc {before[e]['accuracy']:.3f} -> {after[e]['accuracy']:.3f}")
        assert after["global"]["auc"] > before["global"]["auc"] + 0.1, "federation did not beat the untrained global"

    # SecAgg must equal the plain weighted mean (up to quantisation error)
    rng = np.random.default_rng(0)
    ups = [[rng.normal(0, 0.01, (5, 3)).astype(np.float32)] for _ in range(4)]
    ns = [90, 380, 500, 160]
    plain = sum(u[0] * n for u, n in zip(ups, ns)) / sum(ns)
    assert np.abs(secure_weighted_mean(ups, ns)[0] - plain).max() < 1e-3, "secagg sum mismatch"
    print("ok")
