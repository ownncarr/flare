"use client";

// @refresh reset
// Remount this presentation after development edits that change hook dependencies.

import Link from "next/link";
import { useCallback, useEffect, useRef, useState } from "react";
import ResearchPanel, { type ResearchState } from "./research-panel";

const API = process.env.NEXT_PUBLIC_FLARE_API ?? "http://localhost:8000";
const SAMPLES = ["benign-1", "benign-2", "benign-3", "malignant-1", "malignant-2", "malignant-3"];
const HOSPITALS = ["pune", "mumbai", "delhi", "chennai"];

const SKY = "#38bdf8";
const GREEN = "#34d399";
const ROSE = "#fb7185";
const AMBER = "#fbbf24";
const VIOLET = "#a78bfa";
const SLATE = "#64748b";

type Entity = { id: string; name: string; size: number };
type Metric = { auc: number; accuracy: number; sensitivity: number; specificity: number };
type Row = Metric & { round: number; seconds: number };
type Stats = { updates?: number; kb?: number; compute_ms?: number; task_ms?: number; eval_ms?: number; loss?: number };
type Event = { t: number; who: string; msg: string };
type State = {
  research?: ResearchState;
  phase: "baseline" | "training" | "trained";
  round: number;
  rounds: number;
  entities: Entity[];
  history: Row[];
  events: Event[];
  started_at: number | null;
  status: Record<string, string>;
  stats: Record<string, Stats>;
  hospitals: Record<string, { malignant_share: number }>;
};
type Preds = Record<string, number>;
type Result = {
  file: string;
  phase: State["phase"];
  truth: "benign" | "malignant" | null;
  predictions: Preds;
  timing_ms: Record<string, number>;
  slices: number[][][];
  at: number; // when it arrived, for the staged reveal
};
/** A test-set evaluation the user actually triggered (by testing a scan). */
type Eval = { phase: State["phase"]; metrics: Record<string, Metric>; ms: number; scans: number };
type Evals = { before?: Eval; after?: Eval };
type Opts = { strategy: "fedavg" | "fedprox"; secagg: boolean; dp: boolean };

// within 5 points of 50% the model is guessing — say so rather than score it right or wrong
const unsure = (p: number) => Math.abs(p - 0.5) < 0.05;
const verdict = (p: number) => (unsure(p) ? "unsure" : p >= 0.5 ? "malignant" : "benign");
const tone = (p: number) => (unsure(p) ? AMBER : p >= 0.5 ? ROSE : GREEN);
const pct = (p: number) => `${Math.round(p * 100)}%`;
const clock = (t: number) => {
  const d = new Date(t);
  return `${d.toTimeString().slice(0, 8)}.${String(d.getMilliseconds()).padStart(3, "0")}`;
};

const STATUS: Record<string, [string, string]> = {
  training: ["Training locally", AMBER],
  uploading: ["Sending update ↑", SKY],
  broadcasting: ["Sending model ↓", SKY],
  collecting: ["Collecting updates", SLATE],
  aggregating: ["Aggregating", VIOLET],
  evaluating: ["Evaluating", VIOLET],
  personalising: ["Personalising", GREEN],
};

/** Each model "analyses" in turn: global first, then the hospitals. */
const revealDelay = (k: number) => 450 + k * 380;

export default function Mvp1() {
  const [st, setSt] = useState<State | null>(null);
  const [res, setRes] = useState<Result | null>(null);
  const [opts, setOpts] = useState<Opts>({ strategy: "fedavg", secagg: true, dp: false });
  const [err, setErr] = useState("");
  const [busy, setBusy] = useState(false);
  const [now, setNow] = useState(() => Date.now());
  // "before" figures exist only if the user tested before training — nothing is precomputed
  const [before, setBefore] = useState<Record<string, Preds>>({});
  const [evals, setEvals] = useState<Evals>({});
  const [batch, setBatch] = useState<Record<string, Result>>({}); // latest "Test all" results by file
  const [testing, setTesting] = useState<{ name: string; i: number } | null>(null); // Test-all progress
  const fileRef = useRef<HTMLInputElement>(null);

  const call = useCallback(async (path: string, init?: RequestInit) => {
    try {
      const r = await fetch(API + path, init);
      const j = await r.json();
      if (!r.ok) throw new Error(j.detail ?? r.statusText);
      setErr("");
      return j;
    } catch (e) {
      setErr(e instanceof TypeError ? "offline" : (e as Error).message);
      return null;
    }
  }, []);

  const refresh = useCallback(async () => {
    const s: State | null = await call("/state");
    if (s) setSt(s);
  }, [call]);

  const predict = useCallback(
    async (blob: Blob, name: string) => {
      const fd = new FormData();
      fd.append("file", blob, name);
      const r: Result | null = await call("/predict", { method: "POST", body: fd });
      if (r?.phase === "baseline") setBefore((b) => ({ ...b, [r.file]: r.predictions }));
      return r ? { ...r, at: Date.now() } : null;
    },
    [call],
  );

  const evaluate = useCallback(async () => {
    const e: Eval | null = await call("/evaluate", { method: "POST" });
    if (e) setEvals((v) => ({ ...v, [e.phase === "baseline" ? "before" : "after"]: e }));
  }, [call]);

  const send = useCallback(
    async (blob: Blob, name: string) => {
      setBusy(true);
      const r = await predict(blob, name);
      if (r) {
        setRes(r);
        if (r.phase !== "training") await evaluate();
      }
      setBusy(false);
    },
    [predict, evaluate],
  );

  /** Walk every sample through all 5 models one at a time, as if picked by hand, then evaluate once. */
  const testAll = useCallback(async () => {
    setBusy(true);
    const out: Record<string, Result> = {};
    for (const [i, s] of SAMPLES.entries()) {
      const name = `nodule-${s}.npy`;
      const blob = await (await fetch(`/mvp1-samples/${name}`)).blob();
      const r = await predict(blob, name);
      if (!r) break;
      setTesting({ name: s, i: i + 1 }); // banner and cards switch together
      out[name] = r;
      setBatch({ ...out });
      setRes(r);
      // let the staged reveal play out on every card, then hold the answer a beat
      await new Promise((ok) => setTimeout(ok, revealDelay(5) + 500));
    }
    setTesting(null);
    if (Object.values(out)[0]?.phase !== "training") await evaluate();
    setBusy(false);
  }, [predict, evaluate]);

  const training = st?.phase === "training";
  const researchBusy = st?.research?.phase === "processing" || st?.research?.phase === "testing";

  // Keep discovering state changes, including training started in another tab
  // or a start response that arrives before the backend enters training.
  useEffect(() => {
    refresh();
    const t = setInterval(refresh, (training || researchBusy) ? 300 : 1000);
    return () => clearInterval(t);
  }, [training, researchBusy, refresh]);

  // The elapsed timer and prediction reveals share a clock that never depends
  // on a previously fetched phase or a stale prediction timestamp.
  useEffect(() => {
    const t = setInterval(() => setNow(Date.now()), 80);
    return () => clearInterval(t);
  }, []);

  const sample = async (s: string) => {
    const r = await fetch(`/mvp1-samples/nodule-${s}.npy`);
    send(await r.blob(), `nodule-${s}.npy`);
  };

  const train = async () => {
    const ok = await call("/train", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify(opts),
    });
    if (ok) {
      setEvals((v) => ({ before: v.before }));
      refresh();
    }
  };

  const reset = async () => {
    const s: State | null = await call("/reset", { method: "POST" });
    if (s) {
      setSt(s);
      // back to the default screen: nothing selected, nothing predicted
      setRes(null);
      setBatch({});
      setBefore({});
      setEvals({});
    }
  };

  const trained = st?.phase === "trained";
  const events = st?.events ?? [];
  const elapsed = st?.started_at
    ? Math.max(0, (training ? now : (events.at(-1)?.t ?? st.started_at)) - st.started_at)
    : 0;
  const research = st?.research;
  const logEvents = [...events, ...(research?.events ?? [])].sort((a, b) => a.t - b.t).slice(-120);
  const researchTesting = research?.phase === "testing";
  const researchElapsed = research?.test_started_at ? Math.max(0, (research.test_finished_at ?? now) - research.test_started_at) / 1000 : 0;
  const displayState = researchTesting && st ? { ...st, status: Object.fromEntries(st.entities.map((e) => [e.id, e.id === research.test_entity ? "evaluating" : "idle"])) } : st;
  const names = Object.fromEntries((st?.entities ?? []).map((e) => [e.id, e]));

  return (
    <main className="fixed inset-0 mx-auto flex h-dvh w-full max-w-[1780px] flex-col gap-2 overflow-hidden p-3">
      <header className="flex shrink-0 items-center justify-between gap-3">
        <div className="flex items-center gap-3">
          <Link
            href="/"
            className="rounded-lg border border-white/10 px-3 py-1.5 text-xs font-semibold text-slate-400 hover:bg-white/5"
          >
            ← Menu
          </Link>
          <h1 className="text-xl font-black tracking-tight lg:text-2xl">
            FLARE <span className="text-sky-400">MVP 1</span>
            <span className="ml-3 hidden text-sm font-medium text-slate-400 xl:inline">
              Live federated training · real lung-nodule CT (LIDC-IDRI)
            </span>
          </h1>
        </div>
        <div className="flex items-center gap-2">
          {research?.test_started_at ? (
            <span className="rounded-full border border-violet-400/30 bg-violet-400/10 px-3 py-1 font-mono text-xs tabular-nums text-violet-200">⏱ Research test {researchTesting ? "elapsed" : "completed in"} {researchElapsed.toFixed(1)} s</span>
          ) : events.length > 0 && (
            <span className="rounded-full border border-white/10 bg-white/5 px-3 py-1 font-mono text-xs tabular-nums text-slate-300">
              ⏱ {training ? "Training elapsed" : "Training completed in"} {(elapsed / 1000).toFixed(1)} s
            </span>
          )}
          <PhaseChip st={st} />
        </div>
      </header>

      {err === "offline" && (
        <div className="shrink-0 rounded-xl border border-rose-400/40 bg-rose-400/10 px-4 py-2 text-sm text-rose-200">
          Backend not reachable at {API}. Start it with{" "}
          <code className="rounded bg-black/40 px-1.5">cd backend; .venv\Scripts\python server.py</code>
          <button onClick={refresh} className="ml-3 underline">
            Retry
          </button>
        </div>
      )}
      {err && err !== "offline" && (
        <div className="shrink-0 rounded-xl border border-amber-400/40 bg-amber-400/10 px-4 py-2 text-sm text-amber-200">
          {err}
        </div>
      )}

      <div className="flex min-h-0 flex-1 flex-col gap-2.5 overflow-y-auto lg:flex-row lg:overflow-hidden">
        {/* ------------------------------------------------ the federation */}
        <section className="flex min-h-0 min-w-0 shrink-0 flex-col lg:flex-1">
          <GlobalCard st={displayState} res={res} now={now} before={before} evals={evals} />
          <Links st={st} />
          <div className="grid shrink-0 grid-cols-2 gap-2 xl:grid-cols-4">
            {HOSPITALS.map((h, k) => (
              <HospitalCard key={h} id={h} k={k + 1} st={displayState} res={res} now={now} name={names[h]?.name ?? h} before={before} />
            ))}
          </div>
          <Log events={logEvents} names={{ ...names, research: { id: "research", name: "Research", size: 0 } }} />
        </section>

        {/* ------------------------------------------------ controls + evidence */}
        <aside className="flex min-h-0 shrink-0 flex-col gap-2 lg:w-[440px] lg:overflow-y-auto">
          <Panel n="1" title="Test scan">
            <div className="flex flex-wrap gap-1.5">
              {SAMPLES.map((s) => (
                <button
                  key={s}
                  disabled={busy || !st || training || researchBusy}
                  onClick={() => sample(s)}
                  className={`rounded-md border px-2 py-1 text-[11px] font-semibold disabled:opacity-40 ${
                    res?.file === `nodule-${s}.npy`
                      ? "border-sky-400 bg-sky-400/15 text-sky-200"
                      : "border-white/10 text-slate-300 hover:bg-white/5"
                  }`}
                >
                  {s}
                </button>
              ))}
              <button
                disabled={busy || !st || training || researchBusy}
                onClick={testAll}
                className="rounded-md border border-white/25 bg-white/10 px-2 py-1 text-[11px] font-bold text-slate-100 hover:bg-white/15 disabled:opacity-40"
              >
                {testing ? `Testing ${testing.i}/${SAMPLES.length}…` : trained ? "Test all 6" : "Test all 6 · baseline"}
              </button>
              <button
                disabled={busy || !st || training || researchBusy}
                onClick={() => fileRef.current?.click()}
                className="rounded-md border border-dashed border-white/20 px-2 py-1 text-[11px] font-semibold text-slate-400 hover:bg-white/5 disabled:opacity-40"
              >
                Upload .npy…
              </button>
              <input
                ref={fileRef}
                type="file"
                accept=".npy"
                hidden
                onChange={(e) => {
                  const f = e.target.files?.[0];
                  if (f) send(f, f.name);
                  e.target.value = "";
                }}
              />
            </div>
            {testing && (
              <div className="mt-2 rounded-lg border border-sky-400/40 bg-sky-400/10 px-2.5 py-1.5">
                <div className="flex items-center gap-2 text-xs font-bold text-sky-200">
                  <span className="h-3 w-3 animate-spin rounded-full border-2 border-sky-400 border-t-transparent" />
                  Testing {testing.name} · {testing.i} of {SAMPLES.length}
                </div>
                <div className="mt-1.5 h-1 overflow-hidden rounded-full bg-white/10">
                  <div
                    className="h-full rounded-full bg-sky-400 transition-all duration-500"
                    style={{ width: `${(testing.i / SAMPLES.length) * 100}%` }}
                  />
                </div>
              </div>
            )}
            {res && (
              <div className="mt-2 flex items-center gap-3">
                <div className="flex gap-1">
                  {res.slices.map((s, k) => (
                    <Slice key={k} data={s} />
                  ))}
                </div>
                <div className="min-w-0 text-xs">
                  <div className="truncate font-semibold text-slate-200">{res.file}</div>
                  {res.truth ? (
                    <div className="mt-0.5">
                      True diagnosis:{" "}
                      <b style={{ color: res.truth === "malignant" ? ROSE : GREEN }}>{res.truth.toUpperCase()}</b>
                    </div>
                  ) : (
                    <div className="mt-0.5 text-slate-500">Not a test-set scan — no ground truth.</div>
                  )}
                  <div className="mt-0.5 font-mono text-[10px] text-slate-500">
                    5 models ·{" "}
                    {Object.values(res.timing_ms)
                      .reduce((a, b) => a + b, 0)
                      .toFixed(1)}{" "}
                    ms total inference
                  </div>
                </div>
              </div>
            )}
          </Panel>

          <Panel n="2" title="Federated training">
            <div className="flex flex-wrap items-center gap-1.5 text-[11px]">
              {(["fedavg", "fedprox"] as const).map((s) => (
                <Toggle key={s} on={opts.strategy === s} onClick={() => setOpts({ ...opts, strategy: s })}>
                  {s === "fedavg" ? "FedAvg" : "FedProx"}
                </Toggle>
              ))}
              <span className="mx-1 h-4 w-px bg-white/10" />
              <Toggle on={opts.secagg} onClick={() => setOpts({ ...opts, secagg: !opts.secagg })}>
                SecAgg
              </Toggle>
              <Toggle on={opts.dp} onClick={() => setOpts({ ...opts, dp: !opts.dp })}>
                Differential privacy
              </Toggle>
            </div>
            <div className="mt-2 flex gap-2">
              <button
                disabled={!st || training || busy || researchBusy}
                onClick={train}
                className="flex-1 rounded-xl bg-sky-400 py-2 text-sm font-bold text-[#04081a] hover:bg-sky-300 disabled:opacity-50"
              >
                {training ? `Training… round ${st?.round}/${st?.rounds}` : trained ? "▶ Train again" : "▶ Train"}
              </button>
              <button
                disabled={!st || training || busy || researchBusy || (st.phase === "baseline" && !res && !Object.keys(batch).length)}
                onClick={reset}
                className="rounded-xl border border-white/15 px-4 text-sm font-semibold text-slate-300 hover:bg-white/5 disabled:opacity-40"
              >
                Reset
              </button>
            </div>
            {training && (
              <div className="mt-2 h-1.5 overflow-hidden rounded-full bg-white/10">
                <div
                  className="h-full rounded-full bg-sky-400 transition-all duration-300"
                  style={{ width: `${((st?.round ?? 0) / (st?.rounds ?? 10)) * 100}%` }}
                />
              </div>
            )}
          </Panel>

          {Object.keys(batch).length > 0 && (
            <AllScans
              batch={batch}
              before={before}
              selected={res?.file}
              onPick={(f) => {
                setRes({ ...batch[f], at: Date.now() });
              }}
            />
          )}
          <BeforeAfter st={st} res={res} before={before} evals={evals} />
          <ResearchPanel now={now} research={st?.research} disabled={!st || training || busy} call={call} refresh={refresh} />
        </aside>
      </div>
    </main>
  );
}

/* ------------------------------------------------------------------ cards */

function GlobalCard(props: { st: State | null; res: Result | null; now: number; before: Record<string, Preds>; evals: Evals }) {
  const { st, res, now, before, evals } = props;
  const s = st?.stats.global ?? {};
  const version = st?.phase === "baseline" ? "untrained" : `v${st?.round ?? 0}`;
  const auc = st?.phase === "baseline" ? evals.before?.metrics.global.auc : st?.history.at(-1)?.auc;
  return (
    <div className="shrink-0 rounded-2xl border border-sky-400/40 bg-sky-400/[0.05] p-3">
      <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
        <div className="flex items-center gap-3">
          <div className="flex h-11 w-11 items-center justify-center rounded-xl border-2 border-sky-400 text-xl font-black text-sky-400">
            Σ
          </div>
          <div>
            <div className="flex items-center gap-2">
              <span className="text-lg font-black text-sky-300">Global model</span>
              <span className="rounded bg-sky-400/15 px-1.5 py-0.5 font-mono text-[11px] font-bold text-sky-300">
                {version}
              </span>
              <StatusChip st={st} id="global" />
            </div>
            <div className="text-[11px] leading-snug text-slate-500">
              Server · holds no patient data · sees only weight updates
              <br />
              All 5 parties simulated on this PC
            </div>
          </div>
        </div>
        <div className="flex flex-1 flex-wrap gap-1.5">
          <Stat label="Round" value={st ? `${st.round}/${st.rounds}` : "—"} />
          <Stat label="Aggregation" value={s.task_ms !== undefined ? `${s.task_ms} ms` : "—"} />
          <Stat label="Evaluation" value={s.eval_ms !== undefined ? `${s.eval_ms} ms` : "—"} />
          <Stat label="Updates in" value={String(s.updates ?? 0)} />
          <Stat label="Received" value={`${Math.round(s.kb ?? 0)} KB`} />
          <Stat label="Test AUC" value={auc?.toFixed(3) ?? "—"} accent={SKY} />
        </div>
        <Prediction id="global" k={0} res={res} now={now} before={before} wide />
      </div>
    </div>
  );
}

function HospitalCard(props: {
  id: string;
  k: number;
  st: State | null;
  res: Result | null;
  now: number;
  name: string;
  before: Record<string, Preds>;
}) {
  const { id, k, st, res, now, name, before } = props;
  const s = st?.stats[id] ?? {};
  const color = STATUS[st?.status[id] ?? "idle"]?.[1];
  const size = st?.entities.find((e) => e.id === id)?.size;
  return (
    <div
      className="flex flex-col gap-2 rounded-2xl border p-3 transition-colors"
      style={{
        borderColor: color ? `${color}88` : "rgba(52,211,153,.3)",
        background: color ? `${color}0f` : "rgba(52,211,153,.03)",
      }}
    >
      <div className="flex items-center justify-between gap-2">
        <span className="text-base font-black">{name}</span>
        <StatusChip st={st} id={id} />
      </div>
      <div className="-mt-1.5 text-[11px] text-slate-500">
        {size ?? "…"} local scans · {Math.round((st?.hospitals[id]?.malignant_share ?? 0) * 100)}% malignant
      </div>
      <div className="grid grid-cols-2 gap-1">
        <Stat label="Last task" value={s.task_ms !== undefined ? `${s.task_ms} ms` : "—"} />
        <Stat label="Loss" value={s.loss?.toFixed(3) ?? "—"} />
        <Stat label="Updates sent" value={String(s.updates ?? 0)} />
        <Stat label="Data sent" value={`${Math.round(s.kb ?? 0)} KB`} />
      </div>
      <Prediction id={id} k={k} res={res} now={now} before={before} />
    </div>
  );
}

function Prediction(props: {
  id: string;
  k: number;
  res: Result | null;
  now: number;
  before: Record<string, Preds>;
  wide?: boolean;
}) {
  const { id, k, res, now, before, wide } = props;
  const box = `rounded-xl border border-white/10 bg-black/20 px-2.5 py-1.5 ${wide ? "min-w-[230px]" : ""}`;
  if (!res) return <div className={`${box} text-[11px] text-slate-600`}>No scan yet</div>;
  if (now - res.at < revealDelay(k)) {
    return (
      <div className={`${box} flex items-center gap-2 text-[11px] text-sky-300`}>
        <span className="h-3 w-3 animate-spin rounded-full border-2 border-sky-400 border-t-transparent" />
        Analysing scan…
      </div>
    );
  }
  const p = res.predictions[id];
  const right = res.truth && !unsure(p) ? verdict(p) === res.truth : null;
  const was = res.phase === "trained" ? before[res.file]?.[id] : undefined;
  return (
    <div className={box} style={{ animation: "rise .35s ease-out" }}>
      <div className="flex items-baseline justify-between gap-2">
        <span className="text-lg font-black tabular-nums" style={{ color: tone(p) }}>
          {pct(p)}
          <span className="ml-1.5 text-[11px] font-extrabold">{verdict(p).toUpperCase()}</span>
          {right !== null && <span className={`ml-1 ${right ? "text-emerald-400" : "text-rose-400"}`}>{right ? "✓" : "✗"}</span>}
        </span>
        <span className="font-mono text-[10px] whitespace-nowrap text-slate-500">{res.timing_ms[id]?.toFixed(1)} ms</span>
      </div>
      <div className="text-[10px] text-slate-500">
        {res.phase === "baseline" ? (
          "malignancy risk · baseline model"
        ) : was !== undefined ? (
          <>
            was <b style={{ color: tone(was) }}>{pct(was)}</b> before training
          </>
        ) : (
          "not tested before training"
        )}
      </div>
    </div>
  );
}

/** Weights travel along these, scans never do. Down = model broadcast, up = hospital update. */
function Links({ st }: { st: State | null }) {
  return (
    <svg viewBox="0 0 400 34" preserveAspectRatio="none" className="h-8 w-full shrink-0" aria-hidden>
      {HOSPITALS.map((h, k) => {
        const x = 50 + k * 100;
        const up = st?.status[h] === "uploading";
        const down = st?.status.global === "broadcasting";
        const on = up || down;
        return (
          <line
            key={h}
            x1={x}
            x2={x}
            y1={0}
            y2={34}
            stroke={on ? SKY : "rgba(56,189,248,.25)"}
            strokeWidth={on ? 2.5 : 1.5}
            strokeDasharray="5 6"
            vectorEffect="non-scaling-stroke"
            style={on ? { animation: "march 0.5s linear infinite", animationDirection: up ? "normal" : "reverse" } : undefined}
          />
        );
      })}
    </svg>
  );
}

function Log({ events, names }: { events: Event[]; names: Record<string, Entity> }) {
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    ref.current?.scrollTo({ top: ref.current.scrollHeight });
  }, [events.length, events.at(-1)?.t, events.at(-1)?.msg]);
  return (
    <div className="mt-2 flex min-h-[160px] max-h-[320px] flex-1 flex-col overflow-hidden rounded-2xl lg:min-h-0 lg:max-h-none border border-white/10 bg-black/30">
      <div className="flex items-center justify-between border-b border-white/5 px-3 py-1.5 text-[10px] font-black tracking-widest text-slate-500">
        <span>ACTIVITY LOG</span>
        <span className="flex items-center gap-1.5">
          <span className={`h-1.5 w-1.5 rounded-full ${events.length ? "bg-emerald-400" : "bg-slate-600"}`} />
          {events.length} events
        </span>
      </div>
      <div ref={ref} className="min-h-0 flex-1 overflow-y-auto px-3 py-1.5 font-mono text-[11px] leading-relaxed">
        {events.length === 0 && <div className="text-slate-600">Press Train — every step of the federation appears here.</div>}
        {events.map((e, k) => (
          <div key={k} className="flex gap-2">
            <span className="shrink-0 text-slate-600">{clock(e.t)}</span>
            <span className="w-16 shrink-0 font-bold" style={{ color: e.who === "research" ? VIOLET : e.who === "global" ? SKY : GREEN }}>
              {names[e.who]?.name ?? e.who}
            </span>
            <span className="text-slate-300">{e.msg}</span>
          </div>
        ))}
      </div>
    </div>
  );
}

/* ------------------------------------------------------------------ all scans */

const MODELS = ["global", ...HOSPITALS];
const SHORT: Record<string, string> = { global: "Global", pune: "Pune", mumbai: "Mum", delhi: "Del", chennai: "Chen" };

function AllScans(props: {
  batch: Record<string, Result>;
  before: Record<string, Preds>;
  selected?: string;
  onPick: (file: string) => void;
}) {
  const { batch, before, selected, onPick } = props;
  const files = Object.keys(batch);
  const right = (p: number | undefined, truth: Result["truth"]) => p !== undefined && !unsure(p) && verdict(p) === truth;
  const after = (f: string) => (batch[f].phase === "trained" ? batch[f].predictions : undefined);
  const score = (pick: (f: string) => Preds | undefined) => {
    const tested = files.filter((f) => pick(f));
    const n = tested.reduce((a, f) => a + MODELS.filter((m) => right(pick(f)![m], batch[f].truth)).length, 0);
    return tested.length ? `${n}/${tested.length * MODELS.length}` : "—";
  };
  return (
    <Panel n="★" title="All test scans">
      <div className="mb-1.5 flex gap-3 text-[11px]">
        <span className="text-slate-400">
          Correct before: <b className="text-slate-200">{score((f) => before[f])}</b>
        </span>
        <span className="text-slate-400">
          Correct after: <b className="text-emerald-300">{score(after)}</b>
        </span>
      </div>
      <table className="w-full text-[10px] tabular-nums">
        <thead className="text-[9px] tracking-wider text-slate-500">
          <tr>
            <th className="pb-1 text-left font-semibold">SCAN</th>
            {MODELS.map((m) => (
              <th key={m} className="pb-1 text-right font-semibold" style={{ color: m === "global" ? SKY : undefined }}>
                {SHORT[m].toUpperCase()}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {files.map((f) => {
            const r = batch[f];
            const b = before[f];
            const a = after(f);
            return (
              <tr
                key={f}
                onClick={() => onPick(f)}
                className={`cursor-pointer border-t border-white/5 hover:bg-white/5 ${f === selected ? "bg-sky-400/10" : ""}`}
              >
                <td className="py-1 pr-1 font-semibold whitespace-nowrap" style={{ color: r.truth === "malignant" ? ROSE : GREEN }}>
                  {f.slice(7, -4)}
                </td>
                {MODELS.map((m) => {
                  const p = a?.[m] ?? b?.[m];
                  return (
                    <td key={m} className="py-1 text-right whitespace-nowrap">
                      {b && a && <span style={{ color: tone(b[m]) }}>{Math.round(b[m] * 100)}→</span>}
                      {p !== undefined && (
                        <b style={{ color: tone(p) }}>
                          {Math.round(p * 100)}
                          {right(p, r.truth) ? "✓" : unsure(p) ? "" : "✗"}
                        </b>
                      )}
                    </td>
                  );
                })}
              </tr>
            );
          })}
        </tbody>
      </table>
      <p className="mt-1 text-[10px] text-slate-500">Malignancy risk %, before→after · ✓ matches the true diagnosis · click a row to show it above</p>
    </Panel>
  );
}

/* ------------------------------------------------------------------ before → after */

function BeforeAfter(props: { st: State | null; res: Result | null; before: Record<string, Preds>; evals: Evals }) {
  const { st, evals } = props;
  const result = st?.research?.result;
  const baseline = result?.baseline ?? evals.before?.metrics;
  const trained = result?.trained ?? evals.after?.metrics;
  const projected = result?.research;
  const score = (v: number | undefined) => v === undefined ? "—" : v.toFixed(3);
  return (
    <Panel n="3" title="Baseline → trained → research">
      <p className="mb-2 text-[10px] text-slate-500">AUC · baseline and trained measured on 310 held-out scans · research projected</p>
      <table className="w-full text-[11px] tabular-nums">
        <thead className="text-[9px] uppercase tracking-wider text-slate-500">
          <tr><th className="pb-1 text-left">Model</th><th className="pb-1 text-right">Baseline</th><th className="pb-1 text-right">Trained</th><th className="pb-1 text-right text-violet-300">Research*</th><th className="pb-1 text-right">Gain*</th></tr>
        </thead>
        <tbody>{st?.entities.map((e) => {
          const b = baseline?.[e.id]?.auc;
          const a = trained?.[e.id]?.auc;
          const r = projected?.[e.id]?.auc;
          return <tr key={e.id} className="border-t border-white/5">
            <td className="py-1.5 font-semibold" style={{ color: e.id === "global" ? SKY : "#e2e8f0" }}>{e.name}</td>
            <td className="text-right text-slate-400">{score(b)}</td>
            <td className="text-right font-bold text-sky-300">{score(a)}</td>
            <td className="text-right font-bold text-violet-300">{score(r)}</td>
            <td className="text-right text-emerald-300">{r !== undefined && a !== undefined ? `+${(r - a).toFixed(3)}` : "—"}</td>
          </tr>;
        })}</tbody>
      </table>
      <div className="mt-2 space-y-1.5" aria-label="Global model three-way AUC comparison">
        {([['Baseline', baseline?.global?.auc, SLATE], ['After training', trained?.global?.auc, SKY], ['Research (projected)', projected?.global?.auc, VIOLET]] as const).map(([label, value, color]) => <div key={label} className="text-[10px]">
          <div className="mb-0.5 flex justify-between text-slate-400"><span>{label}</span><b className="tabular-nums" style={{ color }}>{score(value)}</b></div>
          <div className="h-1.5 rounded-full bg-white/5"><div className="h-full rounded-full transition-all duration-700" style={{ width: `${(value ?? 0) * 100}%`, background: color }} /></div>
        </div>)}
      </div>
      <Curve history={st?.history ?? []} start={baseline?.global?.auc} rounds={st?.rounds ?? 10} />
      <p className="text-[10px] text-slate-500">*Research AUC and gain are projections, not test measurements.{!projected && " Run Test research update in step 4 to reveal the third stage."}</p>
    </Panel>
  );
}

function Curve({ history, start, rounds }: { history: Row[]; start?: number; rounds: number }) {
  const W = 400;
  const H = 64;
  const x = (r: number) => 24 + (r / rounds) * (W - 34);
  const y = (a: number) => H - 12 - ((a - 0.5) / 0.5) * (H - 24);
  const pts = [...(start !== undefined ? [[0, start]] : []), ...history.map((h) => [h.round, h.auc])];
  return (
    <svg viewBox={`0 0 ${W} ${H}`} className="mt-1 w-full" role="img" aria-label="Global model AUC per round">
      {[0.5, 0.75, 1].map((a) => (
        <g key={a}>
          <line x1={24} x2={W - 10} y1={y(a)} y2={y(a)} stroke="rgba(255,255,255,.07)" />
          <text x={20} y={y(a) + 3} textAnchor="end" fill={SLATE} fontSize={9}>
            {a.toFixed(2)}
          </text>
        </g>
      ))}
      <text x={W - 10} y={H - 1} textAnchor="end" fill={SLATE} fontSize={9}>
        GLOBAL AUC PER ROUND →
      </text>
      {pts.length > 1 && (
        <polyline
          points={pts.map(([r, a]) => `${x(r)},${y(a)}`).join(" ")}
          fill="none"
          stroke={SKY}
          strokeWidth={2}
          strokeLinejoin="round"
        />
      )}
      {pts.map(([r, a]) => (
        <circle key={r} cx={x(r)} cy={y(a)} r={2.5} fill={SKY} />
      ))}
      {history.length > 0 && (
        <text x={x(history.at(-1)!.round)} y={y(history.at(-1)!.auc) - 6} textAnchor="end" fill={SKY} fontSize={10} fontWeight={800}>
          {history.at(-1)!.auc.toFixed(3)}
        </text>
      )}
    </svg>
  );
}

/* ------------------------------------------------------------------ small parts */

function Stat({ label, value, accent }: { label: string; value: string; accent?: string }) {
  return (
    <div className="min-w-[72px] rounded-lg bg-white/[0.04] px-2 py-1">
      <div className="text-[9px] font-bold tracking-wider text-slate-500 uppercase">{label}</div>
      <div className="font-mono text-xs font-bold tabular-nums" style={{ color: accent ?? "#e2e8f0" }}>
        {value}
      </div>
    </div>
  );
}

function StatusChip({ st, id }: { st: State | null; id: string }) {
  const s = st?.status[id] ?? "idle";
  const [label, color] =
    STATUS[s] ?? (st?.phase === "trained" ? ["Ready", GREEN] : st?.phase === "training" ? ["Waiting", SLATE] : ["Baseline", SLATE]);
  const live = s !== "idle";
  return (
    <span
      className="flex items-center gap-1.5 rounded-full border px-2 py-0.5 text-[10px] font-bold whitespace-nowrap"
      style={{ color, borderColor: `${color}66`, background: `${color}14` }}
    >
      <span
        className="h-1.5 w-1.5 rounded-full"
        style={{ background: color, animation: live ? "breathe 0.8s ease-in-out infinite" : undefined }}
      />
      {label}
    </span>
  );
}

function Slice({ data }: { data: number[][] }) {
  const ref = useRef<HTMLCanvasElement>(null);
  useEffect(() => {
    const ctx = ref.current?.getContext("2d");
    if (!ctx) return;
    const img = ctx.createImageData(28, 28);
    data.flat().forEach((v, k) => {
      img.data.set([v, v, v, 255], k * 4);
    });
    ctx.putImageData(img, 0, 0);
  }, [data]);
  return (
    <canvas
      ref={ref}
      width={28}
      height={28}
      className="h-11 w-11 rounded-md border border-white/10"
      style={{ imageRendering: "pixelated" }}
    />
  );
}

function Panel({ n, title, children }: { n: string; title: string; children: React.ReactNode }) {
  return (
    <div className="rounded-2xl border border-white/10 bg-white/[0.02] px-3.5 py-3">
      <div className="mb-2 flex items-center gap-2 text-xs font-black tracking-widest text-slate-400">
        <span className="flex h-5 w-5 items-center justify-center rounded-full bg-sky-400/15 text-[10px] text-sky-300">
          {n}
        </span>
        {title.toUpperCase()}
      </div>
      {children}
    </div>
  );
}

function Toggle({ on, onClick, children }: { on: boolean; onClick: () => void; children: React.ReactNode }) {
  return (
    <button
      onClick={onClick}
      aria-pressed={on}
      className={`rounded-md border px-2.5 py-1 font-semibold ${
        on ? "border-sky-400/60 bg-sky-400/15 text-sky-200" : "border-white/10 text-slate-400 hover:bg-white/5"
      }`}
    >
      {children}
    </button>
  );
}

function PhaseChip({ st }: { st: State | null }) {
  if (!st) return null;
  const [label, color] =
    st.phase === "training"
      ? [`TRAINING · ROUND ${st.round}/${st.rounds}`, SKY]
      : st.phase === "trained"
        ? ["FEDERATED MODELS", GREEN]
        : ["BASELINE MODELS", AMBER];
  return (
    <span
      className="rounded-full border px-3 py-1 text-[11px] font-black tracking-widest"
      style={{ color, borderColor: `${color}66`, background: `${color}14` }}
    >
      {label}
    </span>
  );
}
