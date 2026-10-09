"use client";

import Link from "next/link";
import { useCallback, useEffect, useRef, useState } from "react";
import Scene from "./scene";
import { ACTS, PRINCIPLES, STEPS } from "./steps";

/** Breath between narrated lines — without it every beat sounds clipped. */
const BEAT_PAUSE = 480;

export default function Page() {
  const [started, setStarted] = useState(false);
  const [voiceOn, setVoiceOn] = useState(true);
  const [playing, setPlaying] = useState(true);
  const [i, setI] = useState(0);
  const [b, setB] = useState(0);
  const [round, setRound] = useState(1);
  const [speaking, setSpeaking] = useState(false);
  const reduced = useReducedMotion();
  const speak = useNarrator();

  const step = STEPS[i];
  const beat = step.beats[Math.min(b, step.beats.length - 1)];
  const act = ACTS[step.act];
  const accuracy = useCountUp(Math.min(94, 78 + round * 2));
  const beatMs = Math.max(3000, beat.say.split(/\s+/).length * 380 + 1100);

  const goStep = useCallback((n: number) => {
    const next = ((n % STEPS.length) + STEPS.length) % STEPS.length;
    setI(next);
    setB(0);
    if (STEPS[next].id === "aggregate" || STEPS[next].id === "pivot") setRound((r) => (r % 12) + 1);
  }, []);

  // last beat of the last step is the end of the deck — hold there, do not loop
  const atEnd = i === STEPS.length - 1 && b === step.beats.length - 1;

  const nextBeat = useCallback(() => {
    if (b + 1 < step.beats.length) setB(b + 1);
    else if (i + 1 < STEPS.length) goStep(i + 1);
    else setPlaying(false);
  }, [b, i, step.beats.length, goStep]);

  const prevBeat = useCallback(() => {
    if (b > 0) setB(b - 1);
    else {
      const p = (i - 1 + STEPS.length) % STEPS.length;
      setI(p);
      setB(STEPS[p].beats.length - 1);
    }
  }, [b, i]);

  // one clock for voice, caption and scene: the beat
  useEffect(() => {
    if (!started || !playing) return;
    let done = false;
    let tail: ReturnType<typeof setTimeout>;
    const finish = () => {
      if (done) return;
      done = true;
      nextBeat();
    };
    // let the sentence land before moving on
    const settle = () => {
      tail = setTimeout(finish, BEAT_PAUSE);
    };
    // speech can silently fail to fire onend, so a timer always backs it up
    const guard = setTimeout(finish, voiceOn ? beatMs * 2.6 + 4000 : beatMs);
    const stop = voiceOn ? speak(beat.say, settle, setSpeaking) : undefined;
    return () => {
      done = true;
      clearTimeout(guard);
      clearTimeout(tail);
      stop?.();
      setSpeaking(false);
    };
  }, [started, playing, voiceOn, beat.say, beatMs, nextBeat, speak]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (!started) return;
      if (e.key === "ArrowRight") nextBeat();
      else if (e.key === "ArrowLeft") prevBeat();
      else if (e.key === "ArrowDown") goStep(i + 1);
      else if (e.key === "ArrowUp") goStep(i - 1);
      else if (e.key === " ") {
        e.preventDefault();
        setPlaying((p) => !p);
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [started, i, nextBeat, prevBeat, goStep]);

  return (
    <main className="mx-auto flex h-screen w-full max-w-[1780px] flex-col gap-2 overflow-hidden p-3">
      {!started && (
        <Cover
          onStart={(v) => {
            setVoiceOn(v);
            setRound(1);
            goStep(0);
            setStarted(true);
          }}
        />
      )}

      <header className="flex shrink-0 items-center justify-between gap-3">
        <h1 className="text-xl font-black tracking-tight lg:text-2xl">
          FLARE
          <span className="ml-3 hidden text-sm font-medium text-slate-400 md:inline">
            Federated Learning Architecture for Respiratory Examination
          </span>
        </h1>
        <div className="flex items-center gap-2 text-xs">
          <button
            onClick={() => {
              setStarted(false);
              setPlaying(true);
            }}
            className="rounded-lg border border-white/10 px-3 py-1.5 font-semibold text-slate-400 hover:bg-white/5"
          >
            ☰ Menu
          </button>
          <button
            onClick={() => setVoiceOn((v) => !v)}
            className={`rounded-lg border px-3 py-1.5 font-semibold transition-colors ${
              voiceOn
                ? "border-sky-400/40 bg-sky-400/10 text-sky-300"
                : "border-white/10 text-slate-400 hover:bg-white/5"
            }`}
          >
            {voiceOn ? "🔊 Narration on" : "🔇 Narration off"}
          </button>
          <span className="hidden rounded-full border border-white/10 bg-white/5 px-3 py-1.5 text-slate-500 lg:inline">
            ← → beat · ↑ ↓ step · space pause
          </span>
        </div>
      </header>

      {/* never scrolls: below lg the side rail drops out rather than pushing the page taller */}
      <div className="flex min-h-0 flex-1 flex-col gap-2.5 overflow-hidden lg:flex-row">
        <section className="flex min-h-0 min-w-0 flex-1 flex-col gap-2">
          <div className="min-h-0 flex-1">
            <Scene step={step} beat={b} round={round} accuracy={accuracy} reduced={reduced} />
          </div>

          {/* the line the audience reads while they hear it */}
          <div
            className="flex shrink-0 items-center gap-4 rounded-2xl border px-4 py-2.5"
            style={{ borderColor: `${act.accent}44`, background: act.soft }}
          >
            <SpeakingBars on={speaking} color={act.accent} />
            <p key={`${i}-${b}`} className="slam text-lg leading-snug font-bold sm:text-[22px]">
              {beat.cap}
            </p>
          </div>
        </section>

        <aside className="hidden min-h-0 flex-col gap-2.5 overflow-y-auto lg:flex lg:w-[290px] lg:shrink-0 xl:w-[330px]">
          <div className="rounded-2xl border border-white/10 bg-white/[0.02] p-4">
            <div className="flex items-center justify-between">
              <span className="text-xs font-black tracking-widest" style={{ color: act.accent }}>
                {act.n} · {act.name.toUpperCase()}
              </span>
              <span className="text-xs text-slate-500">
                {i + 1}/{STEPS.length}
              </span>
            </div>
            <h2 className="mt-2 text-lg leading-snug font-bold">{step.title}</h2>

            <ul className="mt-3 space-y-2">
              {step.beats.map((x, n) => (
                <li
                  key={x.cap}
                  className={`flex gap-2 text-sm leading-relaxed transition-colors ${
                    n === b ? "font-semibold text-slate-100" : n < b ? "text-slate-600" : "text-slate-500"
                  }`}
                >
                  <span style={{ color: n <= b ? act.accent : "#334155" }}>{n < b ? "✓" : "▸"}</span>
                  {x.cap}
                </li>
              ))}
            </ul>

            <div className="mt-3 flex flex-wrap gap-2 border-t border-white/10 pt-3">
              {step.tech.map((t) => (
                <span
                  key={t}
                  className="rounded-md border px-2 py-1 text-[11px] font-medium"
                  style={{ borderColor: `${act.accent}33`, background: act.soft, color: act.accent }}
                >
                  {t}
                </span>
              ))}
            </div>
          </div>

          <div className="rounded-2xl border border-white/10 bg-white/[0.02] p-4">
            <div className="text-xs font-bold tracking-widest text-slate-500">CORE PRINCIPLES</div>
            <ul className="mt-3 space-y-2">
              {PRINCIPLES.map((p, n) => {
                const on = n === step.principle;
                return (
                  <li
                    key={p.t}
                    className="rounded-lg border p-2.5 transition-all"
                    style={
                      on
                        ? { borderColor: `${act.accent}66`, background: act.soft }
                        : { borderColor: "transparent", background: "rgba(255,255,255,.02)", opacity: 0.5 }
                    }
                  >
                    <div className="text-sm font-semibold" style={{ color: on ? act.accent : "#cbd5e1" }}>
                      {p.t}
                    </div>
                    <div className="text-xs text-slate-400">{p.d}</div>
                  </li>
                );
              })}
            </ul>
          </div>
        </aside>
      </div>

      <footer className="shrink-0 rounded-2xl border border-white/10 bg-white/[0.02] p-2">
        <div className="flex items-center gap-1 overflow-x-auto">
          <button
            onClick={() => {
              if (atEnd && !playing) {
                setRound(1);
                goStep(0);
                setPlaying(true);
              } else setPlaying((p) => !p);
            }}
            className="mr-1.5 shrink-0 rounded-lg border px-3 py-1.5 text-sm font-semibold whitespace-nowrap"
            style={{ borderColor: `${act.accent}55`, background: act.soft, color: act.accent }}
          >
            {atEnd && !playing ? "↻ Replay" : playing ? "❚❚ Pause" : "▶ Play"}
          </button>
          {STEPS.map((s, n) => {
            const a = ACTS[s.act];
            const on = n === i;
            return (
              <button
                key={s.id}
                onClick={() => goStep(n)}
                className="shrink-0 rounded-lg px-2 py-1.5 text-[11px] font-semibold whitespace-nowrap transition-colors"
                style={
                  on
                    ? { background: a.accent, color: "#04081a" }
                    : { color: "#64748b", borderBottom: `2px solid ${a.accent}44` }
                }
              >
                <span className="mr-1 opacity-60">{n + 1}</span>
                {s.tab}
              </button>
            );
          })}
        </div>
        <div className="mt-2 h-[3px] overflow-hidden rounded-full bg-white/10">
          <div
            key={`${i}-${b}-${playing}`}
            className="sweep h-full"
            style={{
              background: act.accent,
              animationDuration: `${beatMs}ms`,
              animationPlayState: playing && started ? "running" : "paused",
            }}
          />
        </div>
      </footer>
    </main>
  );
}

/* ------------------------------------------------------------------ */

function Cover({ onStart }: { onStart: (voice: boolean) => void }) {
  return (
    <div className="fixed inset-0 z-50 flex flex-col items-center justify-center gap-6 bg-[#04081a]/95 p-6 text-center backdrop-blur">
      <div className="text-xs font-black tracking-[0.4em] text-sky-400">MIT SCHOOL OF COMPUTING</div>
      <h1 className="text-5xl font-black tracking-tight sm:text-7xl">FLARE</h1>
      <p className="max-w-2xl text-lg text-slate-300 sm:text-xl">
        Federated Learning Architecture for Respiratory Examination — privacy-preserving early lung
        cancer detection across Indian hospitals.
      </p>
      <div className="mt-2 grid w-full max-w-3xl gap-4 text-left sm:grid-cols-2">
        <div className="flex flex-col gap-3 rounded-2xl border border-sky-400/40 bg-sky-400/[0.06] p-5">
          <div className="text-xs font-black tracking-widest text-sky-400">DEMO</div>
          <h2 className="text-2xl font-bold">Story mode</h2>
          <p className="flex-1 text-sm text-slate-400">
            14 narrated steps on a map of India. Data stays local, knowledge travels.
          </p>
          <div className="flex flex-wrap gap-2">
            <button
              onClick={() => onStart(true)}
              className="rounded-xl bg-sky-400 px-5 py-2.5 text-sm font-bold text-[#04081a] hover:bg-sky-300"
            >
              ▶ With narration
            </button>
            <button
              onClick={() => onStart(false)}
              className="rounded-xl border border-white/15 px-5 py-2.5 text-sm font-semibold text-slate-300 hover:bg-white/5"
            >
              Silent
            </button>
          </div>
        </div>

        <Link
          href="/mvp1"
          className="flex flex-col gap-3 rounded-2xl border border-emerald-400/40 bg-emerald-400/[0.06] p-5 hover:bg-emerald-400/[0.1]"
        >
          <div className="flex items-center justify-between">
            <span className="text-xs font-black tracking-widest text-emerald-400">MVP 1</span>
            <span className="rounded-full border border-emerald-400/40 bg-emerald-400/10 px-2.5 py-0.5 text-[11px] font-bold text-emerald-300">
              LIVE
            </span>
          </div>
          <h2 className="text-2xl font-bold">Live federation</h2>
          <p className="flex-1 text-sm text-slate-400">
            A global model and 4 hospitals train for real with FedAvg. Test a scan before and after.
          </p>
          <span className="w-fit rounded-xl bg-emerald-400 px-5 py-2.5 text-sm font-bold text-[#04081a]">Open →</span>
        </Link>
      </div>
    </div>
  );
}

function SpeakingBars({ on, color }: { on: boolean; color: string }) {
  return (
    <div className="flex h-6 shrink-0 items-end gap-[3px]" aria-hidden>
      {[0, 1, 2, 3].map((n) => (
        <span
          key={n}
          className={on ? "bars" : undefined}
          style={{
            width: 3,
            height: on ? 22 : 6,
            background: color,
            borderRadius: 2,
            opacity: on ? 1 : 0.3,
            animationDelay: `${n * 0.13}s`,
          }}
        />
      ))}
    </div>
  );
}

/* ------------------------------------------------------------------ */

/** Speech engines read initialisms as words; spell out the ones that matter. */
const SAY_AS: [RegExp, string][] = [
  [/\bCT\b/g, "C T"],
  [/\bPACS\b/g, "PACKS"],
  [/\bFedAvg\b/g, "Fed Average"],
  [/\bGrad-CAM\b/g, "Grad Cam"],
  [/\bTLS\b/g, "T L S"],
  [/\bSecAgg\+?/g, "Sec Agg Plus"],
  [/\bMONAI\b/g, "Moh-nye"],
  [/\bPyTorch\b/g, "Pie Torch"],
  [/\bABDM\b/g, "A B D M"],
  [/\bFLARE\b/g, "Flare"],
  [/\bAI\b/g, "A I"],
];

/** Google US English is the pick; the rest only matter on machines without it. */
const VOICE_RANK: RegExp[] = [
  /google us english/i,
  /google uk english/i,
  /natural/i,
  /\b(aria|ava|emma|jenny|andrew|brian|guy|sonia|libby)\b/i,
  /\b(samantha|karen|moira|daniel|serena)\b/i,
];

function rankVoice(vs: SpeechSynthesisVoice[]) {
  for (const re of VOICE_RANK) {
    const hit = vs.find((v) => re.test(v.name) || re.test(v.lang));
    if (hit) return hit;
  }
  return vs[0];
}

/** Web Speech API — no dependency, no audio files. */
function useNarrator() {
  const [voices, setVoices] = useState<SpeechSynthesisVoice[]>([]);
  const [uri, setUri] = useState("");
  const chosen = useRef("");
  chosen.current = uri;

  useEffect(() => {
    const synth = typeof window !== "undefined" ? window.speechSynthesis : undefined;
    if (!synth) return;
    const load = () => {
      const en = synth.getVoices().filter((v) => v.lang.toLowerCase().startsWith("en"));
      if (!en.length) return;
      setVoices(en);
      setUri((cur) => cur || rankVoice(en)?.voiceURI || "");
    };
    load();
    synth.addEventListener("voiceschanged", load);
    return () => synth.removeEventListener("voiceschanged", load);
  }, []);

  const speak = useCallback(
    (text: string, onDone: () => void, onSpeaking: (v: boolean) => void) => {
      const synth = typeof window !== "undefined" ? window.speechSynthesis : undefined;
      if (!synth) return () => {};
      let said = SAY_AS.reduce((t, [re, to]) => t.replace(re, to), text);
      if (!/[.?!]$/.test(said)) said += ".";

      synth.cancel();
      // Chrome drops an utterance queued in the same tick as cancel()
      const t = setTimeout(() => {
        const u = new SpeechSynthesisUtterance(said);
        const v = synth.getVoices().find((x) => x.voiceURI === chosen.current);
        if (v) {
          u.voice = v;
          u.lang = v.lang;
        }
        u.rate = 0.95;
        u.pitch = 1.02;
        u.volume = 1;
        u.onstart = () => onSpeaking(true);
        u.onend = onDone;
        u.onerror = onDone;
        synth.speak(u);
      }, 90);
      return () => {
        clearTimeout(t);
        synth.cancel();
      };
    },
    [uri],
  );

  return speak;
}

function useReducedMotion() {
  const [reduced, setReduced] = useState(false);
  useEffect(() => {
    const m = window.matchMedia("(prefers-reduced-motion: reduce)");
    const sync = () => setReduced(m.matches);
    sync();
    m.addEventListener("change", sync);
    return () => m.removeEventListener("change", sync);
  }, []);
  return reduced;
}

function useCountUp(target: number) {
  const [v, setV] = useState(target);
  const from = useRef(target);
  useEffect(() => {
    const start = performance.now();
    const a = from.current;
    let raf = 0;
    const tick = (t: number) => {
      const p = Math.min(1, (t - start) / 700);
      const val = Math.round(a + (target - a) * (1 - (1 - p) ** 3));
      setV(val);
      from.current = val;
      if (p < 1) raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [target]);
  return v;
}
