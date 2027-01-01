"""FLARE MVP 1 API. Run: .venv\\Scripts\\python server.py  → http://localhost:8000"""

from __future__ import annotations

import hashlib
import io
import threading
import time
from dataclasses import asdict
from pathlib import Path

import numpy as np
import uvicorn
from fastapi import FastAPI, HTTPException, UploadFile
from fastapi.middleware.cors import CORSMiddleware

import fl
from research_demo import ResearchDemo

SAMPLES = Path(__file__).parent.parent / "public" / "mvp1-samples"
MAX_UPLOAD = 1 << 20  # a 28³ float64 volume is ~176 KB

fed = fl.Federation.boot()
lock = threading.Lock()
research = ResearchDemo()
x_test, y_test = fed.data["test"]
# recognise our own test volumes so the UI can show the true diagnosis next to the prediction
truth = {hashlib.sha1(v.tobytes()).hexdigest(): int(l) for v, l in zip(x_test, y_test)}


def export_samples(n_each=3):
    """Drop a few held-out test volumes into public/ so there is always something to upload.

    Picked as clear cases the default federated run gets right — a demo file that flips the wrong
    way mid-presentation teaches nothing. The test-set AUC panel stays the unbiased measure.
    """
    if SAMPLES.exists():
        return
    fed.train(fl.Options())
    p = fl.predict(fed.models["global"], x_test)
    fed.reset()
    SAMPLES.mkdir(parents=True)
    for label, name, ok in ((0, "benign", p < 0.3), (1, "malignant", p > 0.7)):
        idx = np.flatnonzero((y_test == label) & ok)
        for k, i in enumerate(np.random.default_rng(fl.SEED).choice(idx, n_each, replace=False), 1):
            np.save(SAMPLES / f"nodule-{name}-{k}.npy", x_test[i])


export_samples()

app = FastAPI(title="FLARE MVP 1")
app.add_middleware(CORSMiddleware, allow_origins=["http://localhost:3000"], allow_methods=["*"], allow_headers=["*"])


def state():
    return {
        "phase": fed.phase,
        "research": research.snapshot(),
        "round": fed.round,
        "rounds": fl.ROUNDS,
        "entities": [{"id": "global", "name": "Global", "size": 0}]
        + [{"id": h, "name": c["name"], "size": len(fed.parts[h][1])} for h, c in fl.HOSPITALS.items()],
        "history": fed.history,
        "events": fed.events[-80:],
        "started_at": fed.events[0]["t"] if fed.events else None,  # the log is trimmed; the clock is not
        "status": fed.status,
        "stats": fed.stats,
        "hospitals": {h: {"malignant_share": c["mal"]} for h, c in fl.HOSPITALS.items()},
    }


@app.get("/state")
def get_state():
    return state()


@app.post("/predict")
async def predict(file: UploadFile):
    raw = await file.read(MAX_UPLOAD + 1)
    if len(raw) > MAX_UPLOAD:
        raise HTTPException(413, "File too large — expected one 28×28×28 .npy volume.")
    try:
        v = np.load(io.BytesIO(raw), allow_pickle=False)
    except Exception:
        raise HTTPException(400, "Not a .npy file.")
    v = np.asarray(v, dtype=np.float32).squeeze()
    if v.shape != (28, 28, 28) or not np.isfinite(v).all():
        raise HTTPException(400, f"Expected a 28×28×28 volume, got {tuple(v.shape)}.")
    if v.max() > 1.0:  # raw 0–255 intensities
        v = v / 255.0
    models = fed.models  # snapshot: training swaps this dict's entries, never mutates arrays
    preds, timing = {}, {}
    for e in fl.ENTITIES:
        t = time.perf_counter()
        preds[e] = round(float(fl.predict(models[e], v[None])[0]), 3)
        timing[e] = round((time.perf_counter() - t) * 1000, 1)

    label = truth.get(hashlib.sha1(v.tobytes()).hexdigest())
    return {
        "file": file.filename,
        "phase": fed.phase,
        "truth": None if label is None else ("malignant" if label else "benign"),
        "predictions": preds,
        "timing_ms": timing,  # real per-model inference time on this machine
        # three orthogonal centre slices for the preview
        "slices": [(s * 255).astype(int).tolist() for s in (v[14], v[:, 14], v[:, :, 14])],
    }


@app.post("/evaluate")
def evaluate():
    """Score the 5 models as they are right now on the 310 held-out test scans."""
    if not lock.acquire(blocking=False):
        raise HTTPException(409, "An update is running.")
    try:
        t = time.perf_counter()
        m = fed.metrics()
        research.record(fed.phase, m)
        return {"phase": fed.phase, "metrics": m, "ms": round((time.perf_counter() - t) * 1000), "scans": len(y_test)}
    finally:
        lock.release()


@app.post("/train")
def train(opt: dict | None = None):
    try:
        o = fl.Options(**{k: v for k, v in (opt or {}).items() if k in asdict(fl.Options())})
        o.rounds = max(1, min(int(o.rounds), 20))
    except (ValueError, TypeError) as e:
        raise HTTPException(422, "Invalid training options.") from e
    if not lock.acquire(blocking=False):
        raise HTTPException(409, "An update is already running.")
    research.reset(keep_baseline=True)
    fed.reset()
    fed.phase = "training"

    def run():
        try:
            fed.train(o)
        finally:
            lock.release()

    threading.Thread(target=run, daemon=True).start()
    return {"started": True, "options": asdict(o)}


@app.post("/reset")
def reset():
    if not lock.acquire(blocking=False):
        raise HTTPException(409, "An update is running.")
    try:
        fed.reset()
        research.reset()
        return state()
    finally:
        lock.release()


@app.post("/research/upload")
async def upload_research(file: UploadFile):
    if not research.snapshot()["unlocked"] or fed.phase != "trained":
        raise HTTPException(409, "Complete baseline testing, training, and post-training testing first.")
    raw = await file.read(15 * 1024 * 1024 + 1)
    if len(raw) > 15 * 1024 * 1024:
        raise HTTPException(413, "PDF must be 15 MB or smaller.")
    if not (file.filename or "").lower().endswith(".pdf") or not raw.startswith(b"%PDF-"):
        raise HTTPException(400, "Upload a PDF research paper.")
    if not lock.acquire(blocking=False):
        raise HTTPException(409, "An update is already running.")
    try:
        research.start(Path(file.filename).name)
        def run():
            try:
                research.run()
            finally:
                lock.release()
        threading.Thread(target=run, daemon=True).start()
    except ValueError as e:
        lock.release()
        raise HTTPException(409, str(e))
    except Exception:
        lock.release()
        raise
    return research.snapshot()


@app.post("/research/test")
def test_research():
    if not lock.acquire(blocking=False):
        raise HTTPException(409, "Wait for the current update to finish.")
    try:
        research.start_test()
    except ValueError as e:
        lock.release()
        raise HTTPException(409, str(e))
    def run():
        try:
            research.run_test()
        finally:
            lock.release()
    try:
        threading.Thread(target=run, daemon=True).start()
    except Exception:
        lock.release()
        raise
    return research.snapshot()


if __name__ == "__main__":
    uvicorn.run(app, host="127.0.0.1", port=8000)
