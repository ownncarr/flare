"use client";

import { useRef, useState } from "react";

type Metric = { auc: number; accuracy: number; sensitivity: number; specificity: number };
type Scores = Record<string, Metric>;
export type ResearchState = {
  phase: "idle" | "processing" | "ready" | "testing" | "tested" | "error";
  step: number;
  events: { t: number; who: string; msg: string }[];
  test_started_at: number | null;
  test_finished_at: number | null;
  test_completed: number;
  test_total: number;
  test_entity: string | null;
  test_sample: string | null;
  file: string | null;
  unlocked: boolean;
  stages: string[];
  paper: { title: string; url: string; pdf: string; method: string };
  result: { baseline: Scores; trained: Scores; research: Scores; simulated: true } | null;
};
type Props = {
  research?: ResearchState;
  disabled: boolean;
  now: number;
  call: (path: string, init?: RequestInit) => Promise<unknown>;
  refresh: () => Promise<void>;
};
const button = "rounded-lg px-3 py-2 text-xs font-bold disabled:cursor-not-allowed disabled:opacity-40";

export default function ResearchPanel({ research: r, disabled, now, call, refresh }: Props) {
  const input = useRef<HTMLInputElement>(null);
  const [pending, setPending] = useState(false);
  const processing = r?.phase === "processing";
  const testing = r?.phase === "testing";
  const blocked = disabled || pending || processing || testing || !r?.unlocked;
  const elapsed = r?.test_started_at ? Math.max(0, ((r.test_finished_at ?? now) - r.test_started_at) / 1000) : 0;
  const upload = async (file: File) => {
    setPending(true);
    try {
      const fd = new FormData();
      fd.append("file", file);
      await call("/research/upload", { method: "POST", body: fd });
      await refresh();
    } finally { setPending(false); }
  };
  const test = async () => {
    setPending(true);
    try {
      await call("/research/test", { method: "POST" });
      await refresh();
    } finally { setPending(false); }
  };
  return (
    <section className="shrink-0 rounded-2xl border border-violet-400/30 bg-violet-400/[0.05] p-3">
      <div className="flex items-center justify-between gap-2">
        <h2 className="text-xs font-black tracking-wider text-violet-200">4 · Research evolution</h2>
        <span className="rounded-full border border-violet-400/30 px-2 py-0.5 text-[10px] font-bold text-violet-300">RESEARCH PREVIEW</span>
      </div>
      <div className="mt-2 flex flex-wrap gap-2">
        <button className={`${button} bg-violet-400 text-[#04081a]`} disabled={blocked} onClick={() => input.current?.click()}>
          {pending ? "Working…" : processing ? "Research update in progress…" : r?.file ? "Upload another paper" : "Upload research paper"}
        </button>
        <button className={`${button} border border-emerald-400/40 text-emerald-200`} disabled={disabled || pending || !["ready", "tested"].includes(r?.phase ?? "")} onClick={test}>
          {testing ? `Testing… ${r.test_completed}/${r.test_total}` : "Test research update"}
        </button>
      </div>
      <input ref={input} type="file" accept=".pdf,application/pdf" hidden onChange={(e) => {
        const f = e.target.files?.[0];
        if (f) void upload(f);
        e.target.value = "";
      }} />
      {r?.file && <p className="mt-2 truncate text-xs text-slate-300" title={r.file}>{r.file}</p>}
      {r && r.phase !== "idle" && <ol className="mt-2 space-y-1.5" aria-live="polite">
        {r.stages.map((stage, i) => <li key={stage} className={`flex gap-2 text-[11px] ${i <= r.step ? "text-violet-200" : "text-slate-600"}`}>
          <span>{i < r.step || (["ready", "testing", "tested"].includes(r.phase) && i === r.step) ? "✓" : i === r.step ? "◌" : "○"}</span>
          {stage}
        </li>)}
      </ol>}
      {processing && <div className="mt-2 h-1 overflow-hidden rounded bg-white/10"><div className="h-full bg-violet-400 transition-all duration-700" style={{ width: `${((r.step + 1) / r.stages.length) * 100}%` }} /></div>}
      {r?.phase === "ready" && <p className="mt-2 text-xs font-semibold text-emerald-300">Update ready. Press Test research update to reveal the comparison.</p>}
      {r?.phase === "error" && <p className="mt-2 text-xs text-amber-200">The research preview failed. Upload the paper again to retry.</p>}
      {r?.test_started_at && <div className="mt-3 rounded-lg border border-violet-400/30 bg-violet-400/10 p-2.5" aria-live="polite">
        <div className="flex items-center justify-between gap-2 text-xs font-bold text-violet-200">
          <span className="flex items-center gap-2">{testing && <span className="h-3 w-3 animate-spin rounded-full border-2 border-violet-400 border-t-transparent" />}{testing ? "Testing research update" : r.phase === "tested" ? "Research test completed" : "Research test interrupted"}</span>
          <span className="font-mono tabular-nums">{elapsed.toFixed(1)} s</span>
        </div>
        <div className="mt-2 h-1.5 overflow-hidden rounded-full bg-white/10"><div className="h-full rounded-full bg-violet-400 transition-all duration-300" style={{ width: `${(r.test_completed / r.test_total) * 100}%` }} /></div>
        <p className="mt-1.5 text-[11px] text-slate-400">{testing ? `${r.test_sample ?? "Preparing scans"} · ${r.test_entity ?? "global"} · ${r.test_completed}/${r.test_total} comparisons` : r.phase === "tested" ? "Three-way AUC results are shown in step 3." : "Upload the paper again to retry."}</p>
        <p className="mt-1 text-[10px] text-slate-500">Presentation elapsed time · projected research scores</p>
      </div>}
    </section>
  );
}
