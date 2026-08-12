"use client";

import { useEffect, useRef, useState } from "react";

import { INDIA_STATES, project } from "./india";
import { ACTS, type Step, type StepId } from "./steps";

/** Design space. The viewBox HEIGHT is fixed, so one design unit is always the
 *  same fraction of the container's height whatever the screen; only the WIDTH
 *  is recomputed from the measured aspect, so the scene never letterboxes. */
const H = 636;
const DESIGN_W = 1120;
/** Left text column and right counter column are fixed; the extra width a wide
 *  screen brings is split evenly around the map, so the three columns stay
 *  balanced instead of the map floating in one oversized panel. */
const GUTTER_W = 232;
const STAT_W = 208;
/** On a narrow viewBox the side columns shrink (and scale their contents) so the
 *  centre keeps its room, rather than the middle taking the whole squeeze. */
const sideScale = (vw: number) => Math.max(0.78, Math.min(1, vw / 1240));

/** The map is generated already centred in the stage column. */
const MAP_DX = 0;
const STAGE = { x: GUTTER_W, y: 4, w: DESIGN_W - GUTTER_W - 8, h: 628 };
const STAGE_C = { x: STAGE.x + STAGE.w / 2, y: STAGE.y + STAGE.h / 2 };

/** Measured bounds of each piece of design-space art: what actually has ink in it.
 *  Everything is authored around x=652, which is NOT the stage centre - centring on
 *  the stage instead pushes every panel to the left. */
const ART_CX = 652;
const MAP_ART = { w: 560, cx: ART_CX, cy: 318 };
const OVERLAY_ART = {
  clinical: { w: 900, h: 400, cx: ART_CX, cy: 285 },
  timeline: { w: 840, h: 456, cx: ART_CX, cy: 310 },
  beyond: { w: 888, h: 412, cx: ART_CX, cy: 284 },
} as const;
type ArtKey = keyof typeof OVERLAY_ART;

/** Work out the three columns, and how much the centre art must scale to fit. */
function columns(vw: number, overlay: boolean) {
  const k = sideScale(vw);
  const gutter = GUTTER_W * k;
  const stat = STAT_W * k;
  const x0 = gutter + 16;
  const x1 = vw - 12;
  const band = x1 - x0;

  // on a narrow band the counters give way so the map keeps its room
  const stats = !overlay && band >= 700;
  const mapBand = band - (stats ? stat : 0);

  return {
    k,
    stat,
    x0,
    x1,
    band,
    stats,
    statX: x1 - stat,
    mapCx: x0 + mapBand / 2,
    // only ever shrink the map: it already fills the band's height
    mapK: Math.min(1, (mapBand - 36) / MAP_ART.w),
    panelCx: x0 + band / 2,
  };
}

/** Scale that fills the band with a panel, keeping a little air at the edges. */
function overlayFit(band: number, key: ArtKey) {
  const a = OVERLAY_ART[key];
  return Math.max(0.55, Math.min((band - 36) / a.w, (STAGE.h - 24) / a.h));
}

const P = (lat: number, lon: number): [number, number] => {
  const [x, y] = project(lat, lon);
  return [x + MAP_DX, y];
};

const HUB = { x: 591, y: 327 };
const HUB_R = 44;

type Hosp = {
  id: string;
  letter: string;
  city: string;
  lat: number;
  lon: number;
  dx: number;
  dy: number;
  anchor: "start" | "end" | "middle";
};

const HOSPITALS: Hosp[] = [
  { id: "delhi", letter: "D", city: "Delhi", lat: 28.6139, lon: 77.209, dx: 0, dy: -26, anchor: "middle" },
  { id: "kolkata", letter: "E", city: "Kolkata", lat: 22.5726, lon: 88.3639, dx: 24, dy: 5, anchor: "start" },
  { id: "mumbai", letter: "B", city: "Mumbai", lat: 19.076, lon: 72.8777, dx: -24, dy: -6, anchor: "end" },
  { id: "pune", letter: "A", city: "Pune", lat: 18.5204, lon: 73.8567, dx: -28, dy: 26, anchor: "end" },
  { id: "chennai", letter: "F", city: "Chennai", lat: 13.0827, lon: 80.2707, dx: 24, dy: 6, anchor: "start" },
  { id: "blr", letter: "C", city: "Bengaluru", lat: 12.9716, lon: 77.5946, dx: -24, dy: 8, anchor: "end" },
];

/** Cities that light up when the outbreak spreads — not FLARE clients. */
const SPREAD: [string, number, number][] = [
  ["Hyderabad", 17.385, 78.487],
  ["Ahmedabad", 23.022, 72.571],
  ["Lucknow", 26.847, 80.947],
  ["Jaipur", 26.912, 75.787],
  ["Bhopal", 23.26, 77.41],
  ["Guwahati", 26.14, 91.74],
  ["Patna", 25.594, 85.137],
  ["Nagpur", 21.146, 79.088],
  ["Indore", 22.72, 75.86],
  ["Kochi", 9.93, 76.27],
];

const PINS = HOSPITALS.map((h) => {
  const [x, y] = P(h.lat, h.lon);
  return { ...h, x, y };
});

/** Bowed line from a city pin to the edge of the central hub. */
function linkPath(p: { x: number; y: number }) {
  const dx = HUB.x - p.x;
  const dy = HUB.y - p.y;
  const L = Math.hypot(dx, dy) || 1;
  const sx = p.x + (dx / L) * 15;
  const sy = p.y + (dy / L) * 15;
  const ex = HUB.x - (dx / L) * (HUB_R + 4);
  const ey = HUB.y - (dy / L) * (HUB_R + 4);
  const mx = (sx + ex) / 2 - (dy / L) * 15;
  const my = (sy + ey) / 2 + (dx / L) * 15;
  return `M ${sx.toFixed(1)} ${sy.toFixed(1)} Q ${mx.toFixed(1)} ${my.toFixed(1)} ${ex.toFixed(1)} ${ey.toFixed(1)}`;
}

const LINKS = PINS.map((p) => linkPath(p));

/** Map camera per step: [focus x, focus y, zoom]. */
const MAP_C = { x: 652, y: 318 };
const CAM: Record<StepId, [number, number, number]> = {
  join: [MAP_C.x, MAP_C.y, 1],
  local: [MAP_C.x, MAP_C.y, 1.02],
  train: [MAP_C.x, MAP_C.y, 1.02],
  upload: [MAP_C.x, MAP_C.y, 1],
  aggregate: [MAP_C.x, MAP_C.y, 1.025],
  return: [MAP_C.x, MAP_C.y, 1],
  rounds: [MAP_C.x, MAP_C.y, 0.95],
  predict: [MAP_C.x, MAP_C.y, 1],
  explain: [MAP_C.x, MAP_C.y, 1],
  decide: [MAP_C.x, MAP_C.y, 1],
  outbreak: [MAP_C.x, MAP_C.y, 1.02],
  pivot: [MAP_C.x, MAP_C.y, 1],
  timeline: [MAP_C.x, MAP_C.y, 1],
  beyond: [MAP_C.x, MAP_C.y, 1],
};

type Tone = "good" | "bad" | "info";
type Callout = { b: number; slot: "top" | "bottom"; text: string; tone: Tone };

const CALLOUTS: Partial<Record<StepId, Callout[]>> = {
  join: [
    { b: 0, slot: "top", text: "6 federated clients · 1 shared model", tone: "info" },
    { b: 2, slot: "bottom", text: "One hospital alone = not enough scans", tone: "bad" },
  ],
  local: [
    { b: 0, slot: "top", text: "RULE #1 — raw patient data never leaves", tone: "good" },
    { b: 2, slot: "bottom", text: "No central patient directory anywhere", tone: "bad" },
  ],
  train: [{ b: 1, slot: "top", text: "The model travels. The data stays put.", tone: "good" }],
  upload: [
    { b: 1, slot: "top", text: "Payload: weights · 0 images · 0 identities", tone: "good" },
    { b: 2, slot: "bottom", text: "TLS + SecAgg+ — the server sees only the sum", tone: "info" },
  ],
  aggregate: [
    { b: 0, slot: "top", text: "FedAvg = weighted average of 6 updates", tone: "info" },
    { b: 2, slot: "bottom", text: "Server storage: 0 scans · 0 records", tone: "good" },
  ],
  return: [{ b: 1, slot: "bottom", text: "Tier-2 & tier-3 hospitals get the same model", tone: "good" }],
  rounds: [
    { b: 1, slot: "top", text: "More regions · more scanners · more variation", tone: "info" },
    { b: 2, slot: "bottom", text: "Accuracy rises for everyone at once", tone: "good" },
  ],
  predict: [{ b: 1, slot: "top", text: "Inference runs on-premise", tone: "good" }],
  explain: [{ b: 0, slot: "top", text: "Black box → glass box", tone: "info" }],
  decide: [
    { b: 1, slot: "top", text: "AI-assisted evidence, not an autonomous diagnosis", tone: "info" },
    { b: 2, slot: "bottom", text: "Data stayed local. Knowledge travelled.", tone: "good" },
  ],
  outbreak: [
    { b: 1, slot: "top", text: "Same lungs. Same scanners. A disease nobody has seen.", tone: "bad" },
    { b: 2, slot: "bottom", text: "Centralising data: months of consent and paperwork", tone: "bad" },
  ],
  pivot: [
    { b: 0, slot: "top", text: "No new system — the federation already exists", tone: "good" },
    { b: 2, slot: "bottom", text: "A working detector in days", tone: "good" },
  ],
};

export default function Scene(props: {
  step: Step;
  beat: number;
  round: number;
  accuracy: number;
  reduced: boolean;
}) {
  const box = useRef<HTMLDivElement>(null);
  const [vw, setVw] = useState(DESIGN_W);

  useEffect(() => {
    const el = box.current;
    if (!el) return;
    const ro = new ResizeObserver(([e]) => {
      const { width, height } = e.contentRect;
      if (width > 0 && height > 0) {
        setVw(Math.round(Math.min(2600, Math.max(880, H * (width / height)))));
      }
    });
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  return (
    <div ref={box} className="h-full w-full">
      <Stage {...props} vw={vw} />
    </div>
  );
}

function Stage({
  step,
  beat,
  round,
  accuracy,
  reduced,
  vw,
}: {
  step: Step;
  beat: number;
  round: number;
  accuracy: number;
  reduced: boolean;
  vw: number;
}) {
  const id = step.id;
  const act = ACTS[step.act];
  const accent = act.accent;

  const clinical = id === "predict" || id === "explain" || id === "decide";
  const overlay = clinical || id === "timeline" || id === "beyond";
  const training = id === "train" || id === "rounds" || id === "pivot";
  const uplink = id === "upload" || id === "aggregate" || id === "rounds" || id === "pivot";
  const aggregating = id === "aggregate" || id === "rounds" || id === "pivot";
  const downlink = id === "return" || id === "rounds";
  const locking = id === "local";
  const outbreak = id === "outbreak" || id === "pivot";
  const busy = training || uplink || aggregating || downlink;

  const [camX, camY, s] = CAM[id];
  const camera: React.CSSProperties = {
    transform: `translate(${STAGE_C.x - s * camX}px, ${STAGE_C.y - s * camY}px) scale(${s})`,
    transformOrigin: "0 0",
    transformBox: "view-box",
    transition: reduced ? undefined : "transform 1.2s cubic-bezier(.4,0,.2,1)",
  };

  const calls = (CALLOUTS[id] ?? []).filter((c) => c.b <= beat);

  const col = columns(vw, overlay);
  const sb = { x: col.x0, y: STAGE.y, w: col.band, h: STAGE.h };
  const fitMap = `translate(${col.mapCx.toFixed(1)} ${MAP_ART.cy}) scale(${col.mapK.toFixed(3)}) translate(${-MAP_ART.cx} ${-MAP_ART.cy})`;
  const artKey: ArtKey = clinical ? "clinical" : id === "timeline" ? "timeline" : "beyond";
  const art = OVERLAY_ART[artKey];
  const overlayK = overlayFit(col.band, artKey);
  const fitOverlay = `translate(${col.panelCx.toFixed(1)} ${STAGE_C.y}) scale(${overlayK.toFixed(3)}) translate(${-art.cx} ${-art.cy})`;

  return (
    <svg
      viewBox={`0 0 ${vw} ${H}`}
      className="h-full w-full"
      role="img"
      aria-label={`${step.title}. ${step.beats[beat]?.cap ?? ""}`}
    >
      <defs>
        <clipPath id="stage">
          <rect x={sb.x} y={sb.y} width={sb.w} height={sb.h} rx={18} />
        </clipPath>
        <linearGradient id="card" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%" stopColor="#101c39" />
          <stop offset="100%" stopColor="#0a1226" />
        </linearGradient>
        <radialGradient id="hubGlow">
          <stop offset="0%" stopColor={accent} stopOpacity="0.34" />
          <stop offset="70%" stopColor={accent} stopOpacity="0.05" />
          <stop offset="100%" stopColor={accent} stopOpacity="0" />
        </radialGradient>
        <radialGradient id="hot">
          <stop offset="0%" stopColor="#ef4444" stopOpacity="0.9" />
          <stop offset="55%" stopColor="#f97316" stopOpacity="0.35" />
          <stop offset="100%" stopColor="#f97316" stopOpacity="0" />
        </radialGradient>
        <radialGradient id="cam">
          <stop offset="0%" stopColor="#ef4444" stopOpacity="0.95" />
          <stop offset="40%" stopColor="#f97316" stopOpacity="0.7" />
          <stop offset="72%" stopColor="#facc15" stopOpacity="0.35" />
          <stop offset="100%" stopColor="#facc15" stopOpacity="0" />
        </radialGradient>
        <linearGradient id="wipe" x1="0" y1="0" x2="1" y2="0">
          <stop offset="0%" stopColor={accent} stopOpacity="0" />
          <stop offset="50%" stopColor={accent} stopOpacity="0.20" />
          <stop offset="100%" stopColor={accent} stopOpacity="0" />
        </linearGradient>
        <marker id="arrow" markerWidth="9" markerHeight="9" refX="7" refY="4.5" orient="auto">
          <path d="M0,0 L9,4.5 L0,9 z" fill="#475569" />
        </marker>
      </defs>

      <Gutter step={step} k={col.k} />
      {col.stats && (
        <StatColumn step={step} round={round} accuracy={accuracy} x={col.statX} k={col.k} />
      )}

      <g clipPath="url(#stage)">
        {/* the map layer is centred and scaled into the band it actually gets */}
        <g transform={fitMap}>

        {/* ---------- the map ---------- */}
        <g style={{ opacity: overlay ? 0.05 : 1, transition: "opacity .5s ease" }}>
          <g style={camera}>
            <g transform={`translate(${MAP_DX} 0)`}>
              {INDIA_STATES.map((d, i) => (
                <path
                  key={i}
                  d={d}
                  fill={outbreak ? "rgba(80,20,30,.55)" : "rgba(30,52,94,.5)"}
                  stroke={outbreak ? "rgba(248,113,113,.28)" : "rgba(125,211,252,.22)"}
                  strokeWidth={0.6}
                  style={{ transition: "fill .8s ease, stroke .8s ease" }}
                />
              ))}
            </g>

            {LINKS.map((d, i) => {
              const live = uplink || downlink;
              return (
                <g key={i}>
                  <path
                    d={d}
                    fill="none"
                    stroke={live ? accent : "rgba(148,163,184,.45)"}
                    strokeWidth={live ? 2 : 1.2}
                    strokeDasharray={live ? "5 9" : "3 9"}
                    className={live && !reduced ? "march" : undefined}
                    style={{ transition: "stroke .4s ease" }}
                  />
                  {!reduced && !live && (
                    <g>
                      <animateMotion
                        dur="6s"
                        begin={`${i * 0.9}s`}
                        repeatCount="indefinite"
                        path={d}
                        calcMode="linear"
                        keyPoints="0;1"
                        keyTimes="0;1"
                        rotate="0"
                      />
                      <circle r={2.6} fill="#7dd3fc" opacity={0.55} />
                    </g>
                  )}
                </g>
              );
            })}

            {/* outbreak blooming across the country */}
            {outbreak &&
              SPREAD.map(([name, lat, lon], i) => {
                const [x, y] = P(lat, lon);
                return (
                  <g key={name}>
                    <circle cx={x} cy={y} r={26} fill="url(#hot)" opacity={0.85}>
                      {!reduced && (
                        <animate
                          attributeName="opacity"
                          values="0.15;0.9;0.15"
                          dur="3.4s"
                          begin={`${i * 0.28}s`}
                          repeatCount="indefinite"
                        />
                      )}
                    </circle>
                    <circle cx={x} cy={y} r={2.6} fill="#fca5a5" />
                  </g>
                );
              })}

            <Hub
              accent={accent}
              aggregating={aggregating}
              busy={busy}
              round={round}
              reduced={reduced}
            />

            {PINS.map((p, i) => (
              <Pin
                key={p.id}
                p={p}
                i={i}
                accent={accent}
                training={training}
                locking={locking}
                outbreak={outbreak}
                reduced={reduced}
              />
            ))}

            {/* encrypted parameter updates: hospital -> hub */}
            {!reduced &&
              uplink &&
              LINKS.map((d, i) => (
                <g key={`up-${i}-${id}`}>
                  <animateMotion
                    dur="2.3s"
                    begin={`${i * 0.2}s`}
                    repeatCount="indefinite"
                    path={d}
                    calcMode="linear"
                    keyPoints="0;1"
                    keyTimes="0;1"
                    rotate="0"
                  />
                  <Packet kind="up" accent={accent} />
                </g>
              ))}

            {/* improved global model: hub -> hospital */}
            {!reduced &&
              downlink &&
              LINKS.map((d, i) => (
                <g key={`dn-${i}-${id}`}>
                  <animateMotion
                    dur="2.3s"
                    begin={`${0.9 + i * 0.2}s`}
                    repeatCount="indefinite"
                    path={d}
                    calcMode="linear"
                    keyPoints="1;0"
                    keyTimes="0;1"
                    rotate="0"
                  />
                  <Packet kind="down" accent="#a78bfa" />
                </g>
              ))}
          </g>
        </g>

        </g>

        {/* ---------- full-band overlays ---------- */}
        <g transform={fitOverlay}>
          {clinical && <ClinicalLane id={id} beat={beat} reduced={reduced} />}
          {id === "timeline" && <TimelinePanel beat={beat} reduced={reduced} />}
          {id === "beyond" && <BeyondPanel beat={beat} accent={accent} />}
        </g>

        {/* ---------- beat callouts ---------- */}
        {calls.map((c) => (
          <CalloutPill
            key={`${id}-${c.b}-${c.slot}`}
            x={overlay ? col.panelCx : col.mapCx}
            y={c.slot === "top" ? 56 : 588}
            text={c.text}
            tone={c.tone}
          />
        ))}

        {/* stage-change wipe: you cannot miss that the step moved on */}
        {!reduced && (
          <rect
            key={id}
            className="wipe"
            x={sb.x}
            y={sb.y}
            width={sb.w}
            height={sb.h}
            fill="url(#wipe)"
          />
        )}
      </g>
    </svg>
  );
}

/* ------------------------------------------------------------------ */

function Gutter({ step, k }: { step: Step; k: number }) {
  const act = ACTS[step.act];
  const n = STEP_INDEX[step.id] + 1;

  return (
    <g transform={`scale(${k.toFixed(3)})`}>
      <rect key={`bar-${step.act}`} className="slam" x={14} y={34} width={54} height={4} rx={2} fill={act.accent} />
      <text x={14} y={66} fontSize={13} fontWeight={800} letterSpacing={2.6} fill={act.accent}>
        {act.n}
      </text>
      <text x={14} y={86} fontSize={11.5} fontWeight={600} letterSpacing={0.6} fill="#94a3b8">
        {act.name.toUpperCase()}
      </text>

      {/* the step number, big and in the act colour: the change of stage is the point */}
      <g key={`n-${step.id}`} className="slam">
        <text x={11} y={186} fontSize={76} fontWeight={800} fill={act.accent} letterSpacing={-2}>
          {String(n).padStart(2, "0")}
        </text>
      </g>

      <g key={`hl-${step.id}`} className="slam">
        {step.headline.map((line, i) => (
          <text key={line} x={14} y={244 + i * 36} fontSize={29} fontWeight={800} fill="#f1f5f9">
            {line}
          </text>
        ))}
      </g>

      <line x1={14} y1={382} x2={GUTTER_W - 16} y2={382} stroke="rgba(255,255,255,.1)" />
      <text x={14} y={406} fontSize={11.5} fontWeight={600} letterSpacing={1.4} fill="#64748b">
        STEP {String(n).padStart(2, "0")} / {TOTAL_STEPS}
      </text>
    </g>
  );
}

function StatColumn({
  step,
  round,
  accuracy,
  x,
  k,
}: {
  step: Step;
  round: number;
  accuracy: number;
  x: number;
  k: number;
}) {
  const act = ACTS[step.act];
  const chips: [string, string, string][] = [
    ["HOSPITALS IN FEDERATION", "6", "#e2e8f0"],
    ["AGGREGATION ROUND", String(round).padStart(2, "0"), act.accent],
    ["GLOBAL MODEL ACCURACY", `${accuracy}%`, act.accent],
    ["PATIENT IMAGES SHARED", "0", "#34d399"],
  ];
  if (step.act === "beyond") chips.push(["DAYS TO A NEW DETECTOR", "~10", "#fb7185"]);

  const top = (H / k - (chips.length * 62 - 12)) / 2;

  return (
    <g transform={`scale(${k.toFixed(3)})`}>
      <text x={x / k + 14} y={top - 20} fontSize={9.5} fontWeight={800} letterSpacing={1.8} fill="#475569">
        LIVE
      </text>
      {chips.map(([label, value, color], i) => (
        <g key={label} transform={`translate(${x / k} ${top + i * 62})`}>
          <rect
            width={STAT_W}
            height={50}
            rx={11}
            fill="rgba(255,255,255,.03)"
            stroke="rgba(255,255,255,.09)"
          />
          <text x={14} y={20} fontSize={9} fontWeight={700} letterSpacing={1.1} fill="#64748b">
            {label}
          </text>
          <text x={14} y={41} fontSize={20} fontWeight={800} fill={color}>
            {value}
          </text>
          {label === "PATIENT IMAGES SHARED" && (
            <text x={STAT_W - 14} y={41} textAnchor="end" fontSize={9} fontWeight={700} fill="#34d399">
              ALWAYS
            </text>
          )}
        </g>
      ))}
    </g>
  );
}

const STEP_ORDER: StepId[] = [
  "join",
  "local",
  "train",
  "upload",
  "aggregate",
  "return",
  "rounds",
  "predict",
  "explain",
  "decide",
  "outbreak",
  "pivot",
  "timeline",
  "beyond",
];
const TOTAL_STEPS = STEP_ORDER.length;
const STEP_INDEX = Object.fromEntries(STEP_ORDER.map((s, i) => [s, i])) as Record<StepId, number>;

/* ------------------------------------------------------------------ */

function Hub({
  accent,
  aggregating,
  busy,
  round,
  reduced,
}: {
  accent: string;
  aggregating: boolean;
  busy: boolean;
  round: number;
  reduced: boolean;
}) {
  return (
    <g>
      <circle cx={HUB.x} cy={HUB.y} r={110} fill="url(#hubGlow)" opacity={aggregating ? 1 : 0.55} />
      {!reduced && (
        <circle cx={HUB.x} cy={HUB.y} fill="none" stroke={accent} strokeWidth={1}>
          <animate attributeName="r" values="58;104" dur="4.4s" repeatCount="indefinite" />
          <animate attributeName="opacity" values="0.35;0" dur="4.4s" repeatCount="indefinite" />
        </circle>
      )}
      {aggregating && !reduced && (
        <>
          <circle
            cx={HUB.x}
            cy={HUB.y}
            r={74}
            fill="none"
            stroke={accent}
            strokeWidth={1.3}
            strokeDasharray="6 12"
            opacity={0.7}
          >
            <animateTransform
              attributeName="transform"
              type="rotate"
              from={`0 ${HUB.x} ${HUB.y}`}
              to={`360 ${HUB.x} ${HUB.y}`}
              dur="8s"
              repeatCount="indefinite"
            />
          </circle>
          <circle cx={HUB.x} cy={HUB.y} fill="none" stroke={accent} strokeWidth={1.6}>
            <animate attributeName="r" values="56;98" dur="1.7s" repeatCount="indefinite" />
            <animate attributeName="opacity" values="0.85;0" dur="1.7s" repeatCount="indefinite" />
          </circle>
        </>
      )}

      <circle
        cx={HUB.x}
        cy={HUB.y}
        r={HUB_R}
        fill="#081228"
        stroke={busy ? accent : "rgba(148,163,184,.5)"}
        strokeWidth={2}
        style={{ transition: "stroke .4s ease" }}
      />
      {[0, 1, 2].map((i) => (
        <g key={i}>
          <rect
            x={HUB.x - 26}
            y={HUB.y - 25 + i * 16}
            width={52}
            height={12}
            rx={3}
            fill="#0f2038"
            stroke="rgba(148,163,184,.3)"
          />
          <circle cx={HUB.x - 19} cy={HUB.y - 19 + i * 16} r={2.2} fill={accent}>
            {!reduced && (
              <animate
                attributeName="opacity"
                values={busy ? "0.2;1;0.2" : "0.2;0.6;0.2"}
                dur={busy ? "1.1s" : "3s"}
                begin={`${i * 0.22}s`}
                repeatCount="indefinite"
              />
            )}
          </circle>
        </g>
      ))}
      <text
        x={HUB.x}
        y={HUB.y + 34}
        textAnchor="middle"
        fontSize={9}
        fontWeight={800}
        letterSpacing={1}
        fill="#94a3b8"
      >
        FedAvg
      </text>

      <text
        x={HUB.x}
        y={HUB.y + 68}
        textAnchor="middle"
        fontSize={13}
        fontWeight={800}
        letterSpacing={0.8}
        fill="#e2e8f0"
        stroke="#04081a"
        strokeWidth={3.5}
        paintOrder="stroke"
      >
        FLARE CENTRAL SERVER
      </text>
      <text
        x={HUB.x}
        y={HUB.y + 85}
        textAnchor="middle"
        fontSize={10.5}
        fill="#f87171"
        fontWeight={600}
        stroke="#04081a"
        strokeWidth={3}
        paintOrder="stroke"
      >
        no scans · no records · no directory
      </text>
    </g>
  );
}

function Pin({
  p,
  i,
  accent,
  training,
  locking,
  outbreak,
  reduced,
}: {
  p: (typeof PINS)[number];
  i: number;
  accent: string;
  training: boolean;
  locking: boolean;
  outbreak: boolean;
  reduced: boolean;
}) {
  const ring = outbreak ? "#fb7185" : accent;
  return (
    <g className="rise" style={{ animationDelay: `${i * 70}ms` }}>
      <g opacity={outbreak || training || locking ? 0.55 : 0.25}>
        <circle
          cx={p.x}
          cy={p.y}
          r={22}
          fill="none"
          stroke={ring}
          strokeWidth={1.2}
          className={reduced ? undefined : "breathe-soft"}
          style={{ animationDelay: `${i * 260}ms` }}
        />
      </g>
      {!reduced && (
        <circle cx={p.x} cy={p.y} fill="none" stroke={ring} strokeWidth={1.4}>
          <animate attributeName="r" values="14;30" dur="3s" begin={`${i * 0.4}s`} repeatCount="indefinite" />
          <animate attributeName="opacity" values="0.55;0" dur="3s" begin={`${i * 0.4}s`} repeatCount="indefinite" />
        </circle>
      )}
      <circle cx={p.x} cy={p.y} r={13} fill="#081228" stroke={ring} strokeWidth={2} />
      <text
        x={p.x}
        y={p.y + 4.5}
        textAnchor="middle"
        fontSize={12}
        fontWeight={800}
        fill={ring}
      >
        {p.letter}
      </text>

      {/* what this hospital is doing right now */}
      {locking && <LockBadge x={p.x + 17} y={p.y - 17} />}
      {training && (
        <g transform={`translate(${p.x + 21} ${p.y - 20})`}>
          <circle r={14} fill="#081228" stroke={accent} strokeWidth={1.3} opacity={0.95} />
          <g transform="scale(.72)">
            <NetGlyph cx={0} cy={0} active reduced={reduced} color={accent} />
          </g>
        </g>
      )}

      <text
        x={p.x + p.dx}
        y={p.y + p.dy}
        textAnchor={p.anchor}
        fontSize={13}
        fontWeight={700}
        fill="#e2e8f0"
        stroke="#04081a"
        strokeWidth={3.5}
        paintOrder="stroke"
      >
        {p.city}
      </text>
    </g>
  );
}

function LockBadge({ x, y }: { x: number; y: number }) {
  return (
    <g>
      <circle cx={x} cy={y} r={10} fill="#062b21" stroke="#34d399" strokeWidth={1.4} />
      <Lock cx={x} cy={y + 1} scale={0.5} color="#34d399" />
    </g>
  );
}

const TONES: Record<Tone, [string, string, string]> = {
  good: ["rgba(16,185,129,.16)", "#34d399", "#a7f3d0"],
  bad: ["rgba(248,113,113,.16)", "#f87171", "#fecaca"],
  info: ["rgba(56,189,248,.16)", "#38bdf8", "#bae6fd"],
};

function CalloutPill({ x, y, text, tone }: { x: number; y: number; text: string; tone: Tone }) {
  const [bg, edge, fg] = TONES[tone];
  const w = text.length * 8.2 + 62;
  return (
    <g transform={`translate(${x - w / 2} ${y - 21})`}>
      <g className="rise">
      <rect width={w} height={42} rx={21} fill="#050b1c" opacity={0.94} />
      <rect width={w} height={42} rx={21} fill={bg} stroke={edge} strokeWidth={1.6} />
      <circle cx={24} cy={21} r={5.5} fill={edge} className="breathe" />
      <text x={42} y={27} fontSize={16} fontWeight={700} fill={fg} letterSpacing={0.2}>
        {text}
      </text>
      </g>
    </g>
  );
}

function Lock({ cx, cy, scale = 1, color }: { cx: number; cy: number; scale?: number; color: string }) {
  return (
    <g transform={`translate(${cx} ${cy}) scale(${scale})`}>
      <path d="M -5 -3 a 5 5 0 0 1 10 0" fill="none" stroke={color} strokeWidth={1.8 / scale ** 0.5} />
      <rect x={-7} y={-3} width={14} height={11} rx={2.5} fill={color} opacity={0.9} />
    </g>
  );
}

const LAYERS: [number, number[]][] = [
  [-15, [-11, 0, 11]],
  [0, [-16, -5.5, 5.5, 16]],
  [15, [-11, 0, 11]],
];

function NetGlyph({
  cx,
  cy,
  active,
  reduced,
  color = "#38bdf8",
}: {
  cx: number;
  cy: number;
  active: boolean;
  reduced: boolean;
  color?: string;
}) {
  const c = active ? color : "#475569";
  return (
    <g transform={`translate(${cx} ${cy})`}>
      {LAYERS.slice(0, -1).map(([lx, ys], li) =>
        ys.map((y1) =>
          LAYERS[li + 1][1].map((y2) => (
            <line
              key={`${li}-${y1}-${y2}`}
              x1={lx}
              y1={y1}
              x2={LAYERS[li + 1][0]}
              y2={y2}
              stroke={c}
              strokeWidth={active ? 0.9 : 0.6}
              opacity={0.5}
            >
              {active && !reduced && (
                <animate
                  attributeName="opacity"
                  values="0.15;0.95;0.15"
                  dur="1.5s"
                  begin={`${((y1 + y2 + 40) % 12) * 0.12}s`}
                  repeatCount="indefinite"
                />
              )}
            </line>
          )),
        ),
      )}
      {LAYERS.map(([lx, ys]) => ys.map((y) => <circle key={`${lx}-${y}`} cx={lx} cy={y} r={2.4} fill={c} />))}
    </g>
  );
}

function Packet({ kind, accent }: { kind: "up" | "down"; accent: string }) {
  const up = kind === "up";
  return (
    <g>
      <circle r={17} fill={accent} opacity={0.14} />
      <rect x={-16} y={-11} width={32} height={22} rx={7} fill="#071427" stroke={accent} strokeWidth={1.4} />
      {up ? (
        <Lock cx={0} cy={0} scale={0.58} color={accent} />
      ) : (
        <g fill={accent}>
          <circle cx={-6.5} cy={0} r={2.1} />
          <circle cx={0} cy={-3.8} r={2.1} />
          <circle cx={0} cy={3.8} r={2.1} />
          <circle cx={6.5} cy={0} r={2.1} />
        </g>
      )}
    </g>
  );
}

/* ------------------------------------------------------------------ */

const STATIONS = [284, 468, 652, 836, 1020];
const SW = 82; // station half-width

function ClinicalLane({ id, beat, reduced }: { id: StepId; beat: number; reduced: boolean }) {
  const lit = id === "predict" ? Math.min(3, beat + 1) : id === "explain" ? 4 : 5;
  const on = (i: number) => (i < lit ? 1 : 0.16);

  return (
    <g className="fade">
      <rect x={-800} y={-200} width={3200} height={1100} fill="rgba(4,8,24,.93)" />
      <text x={STAGE_C.x} y={96} textAnchor="middle" fontSize={13} fontWeight={700} fill="#34d399">
        INSIDE ONE HOSPITAL — nothing below leaves the building
      </text>

      {STATIONS.slice(0, -1).map((x, i) => (
        <line
          key={x}
          x1={x + SW + 6}
          y1={286}
          x2={STATIONS[i + 1] - SW - 6}
          y2={286}
          stroke="#475569"
          strokeWidth={1.6}
          markerEnd="url(#arrow)"
          opacity={on(i + 1)}
          style={{ transition: "opacity .5s ease" }}
        />
      ))}

      {STATIONS.map((x, i) => (
        <g key={x} opacity={on(i)} style={{ transition: "opacity .5s ease" }}>
          <rect
            x={x - SW}
            y={200}
            width={SW * 2}
            height={172}
            rx={16}
            fill="url(#card)"
            stroke={i < lit ? "rgba(52,211,153,.5)" : "rgba(255,255,255,.10)"}
          />
          {i === lit - 1 && !reduced && (
            <rect
              x={x - SW - 5}
              y={195}
              width={SW * 2 + 10}
              height={182}
              rx={20}
              fill="none"
              stroke="#34d399"
              strokeWidth={1.4}
              className="breathe"
            />
          )}
        </g>
      ))}

      {/* 1 · the CT arrives from local PACS */}
      <g opacity={on(0)} transform={`translate(${STATIONS[0]} 286)`}>
        <circle r={64} fill="#060d1e" stroke="rgba(125,211,252,.25)" />
        <g transform="scale(.92)">
          <Lungs />
        </g>
        {!reduced && (
          <line x1={-62} x2={62} y1={-60} y2={-60} stroke="#7dd3fc" strokeWidth={1.4} opacity={0.6}>
            <animate attributeName="y1" values="-60;60;-60" dur="3.2s" repeatCount="indefinite" />
            <animate attributeName="y2" values="-60;60;-60" dur="3.2s" repeatCount="indefinite" />
          </line>
        )}
      </g>

      {/* 2 · the local model */}
      <g opacity={on(1)} transform={`translate(${STATIONS[1]} 282)`}>
        <g transform="scale(1.9)">
          <NetGlyph cx={0} cy={0} active reduced={reduced} color="#34d399" />
        </g>
        <Lock cx={0} cy={56} scale={0.75} color="#34d399" />
      </g>

      {/* 3 · risk score */}
      <g opacity={on(2)} transform={`translate(${STATIONS[2]} 0)`}>
        <RiskGauge lit={lit >= 3} />
      </g>

      {/* 4 · Grad-CAM */}
      <g opacity={on(3)} transform={`translate(${STATIONS[3]} 286)`}>
        <circle r={64} fill="#060d1e" stroke="rgba(125,211,252,.25)" />
        <g transform="scale(.92)">
          <Lungs />
        </g>
        {lit >= 4 && (
          <>
            <circle cx={17} cy={-5} r={25} fill="url(#cam)" className={reduced ? undefined : "bloom"} />
            <circle cx={17} cy={-5} r={12} fill="none" stroke="#fecaca" strokeWidth={1.4} strokeDasharray="3 4" />
          </>
        )}
      </g>

      {/* 5 · the radiologist */}
      <g opacity={on(4)} transform={`translate(${STATIONS[4]} 286)`}>
        <g stroke="#7dd3fc" strokeWidth={2} fill="none">
          <circle cx={-22} cy={-30} r={13} />
          <path d="M -46 8 a 24 24 0 0 1 48 0" />
        </g>
        <rect x={4} y={-26} width={52} height={68} rx={8} fill="#0a1730" stroke="rgba(255,255,255,.18)" />
        {[0, 1, 2, 3].map((i) => (
          <line
            key={i}
            x1={13}
            y1={-12 + i * 12}
            x2={47}
            y2={-12 + i * 12}
            stroke="rgba(148,163,184,.55)"
            strokeWidth={1.4}
          />
        ))}
        <path
          d="M 16 34 l 7 7 l 14 -16"
          fill="none"
          stroke="#34d399"
          strokeWidth={3}
          strokeLinecap="round"
          strokeLinejoin="round"
        />
      </g>

      {[
        ["New CT scan", "read from local PACS"],
        ["FLARE model", "on-premise inference"],
        ["Lung cancer risk", "score with confidence"],
        ["Grad-CAM heatmap", "regions that drove it"],
        ["Radiologist decides", "AI-assisted, not autonomous"],
      ].map(([t, s], i) => (
        <g key={t} opacity={on(i)} style={{ transition: "opacity .5s ease" }}>
          <text x={STATIONS[i]} y={404} textAnchor="middle" fontSize={13} fontWeight={700} fill="#e2e8f0">
            {t}
          </text>
          <text x={STATIONS[i]} y={421} textAnchor="middle" fontSize={10.5} fill="#94a3b8">
            {s}
          </text>
        </g>
      ))}

      <text x={STAGE_C.x} y={478} textAnchor="middle" fontSize={12} fill="#94a3b8">
        Patient history stays with the hospital — pulled only with consent via ABDM / ABHA, never from
        a central store.
      </text>
    </g>
  );
}

function Lungs() {
  return (
    <g fill="none" stroke="#7dd3fc" strokeWidth={2.2} strokeLinejoin="round" opacity={0.9}>
      <path d="M0,-46 v22" />
      <path d="M-10,-46 h20" />
      <path d="M-2,-24 C -22,-20 -36,2 -36,26 C -36,42 -24,50 -14,42 C -5,35 -2,16 -2,-2 Z" />
      <path d="M2,-24 C 22,-20 36,2 36,26 C 36,42 24,50 14,42 C 5,35 2,16 2,-2 Z" />
    </g>
  );
}

function RiskGauge({ lit }: { lit: boolean }) {
  const gy = 298;
  const R = 46;
  const len = Math.PI * R;
  const v = 0.87;
  const arc = `M ${-R} ${gy} A ${R} ${R} 0 0 1 ${R} ${gy}`;
  return (
    <g>
      <path d={arc} fill="none" stroke="rgba(148,163,184,.22)" strokeWidth={11} strokeLinecap="round" />
      <path
        d={arc}
        fill="none"
        stroke="#f97316"
        strokeWidth={11}
        strokeLinecap="round"
        strokeDasharray={len}
        strokeDashoffset={lit ? len - len * v : len}
      >
        {lit && (
          <animate attributeName="stroke-dashoffset" from={len} to={len - len * v} dur="1.3s" fill="freeze" />
        )}
      </path>
      <g>
        {lit && (
          <animateTransform
            attributeName="transform"
            type="rotate"
            from={`-90 0 ${gy}`}
            to={`${(v - 0.5) * 180} 0 ${gy}`}
            dur="1.3s"
            fill="freeze"
          />
        )}
        <line x1={0} y1={gy} x2={0} y2={gy - R + 12} stroke="#fbbf24" strokeWidth={3} strokeLinecap="round" />
      </g>
      <circle cx={0} cy={gy} r={4.5} fill="#fbbf24" />
      <text x={0} y={gy + 32} textAnchor="middle" fontSize={26} fontWeight={800} fill="#fbbf24">
        0.87
      </text>
      <text x={0} y={gy + 50} textAnchor="middle" fontSize={11} fontWeight={700} fill="#f87171">
        HIGH RISK
      </text>
    </g>
  );
}

/* ------------------------------------------------------------------ */

const PHASES: [string, string, number, number][] = [
  ["WEEKS 1-2", "First unusual cases", 232, 404],
  ["WEEKS 3-6", "More hospitals join", 404, 576],
  ["WEEKS 6-12", "Peak - triage support", 576, 812],
  ["POST-PEAK", "Recovery planning", 812, 1072],
];

const CURVE =
  "M 232 452 C 350 450, 396 432, 462 398 C 528 364, 560 262, 620 262 C 680 262, 716 340, 776 386 C 844 430, 962 448, 1072 452";

/** x where the marker sits for each beat, tracking the curve. */
const MARKS: [number, number][] = [
  [318, 451],
  [462, 398],
  [640, 262],
  [962, 444],
];

function TimelinePanel({ beat, reduced }: { beat: number; reduced: boolean }) {
  const b = Math.min(beat, MARKS.length - 1);
  return (
    <g className="fade">
      <rect x={-800} y={-200} width={3200} height={1100} fill="rgba(4,8,24,.95)" />
      <text x={STAGE_C.x} y={92} textAnchor="middle" fontSize={13} fontWeight={700} fill="#fb7185">
        AN OUTBREAK ON FLARE&apos;S CLOCK — the model improves while the curve is still rising
      </text>

      {PHASES.map(([label, sub, x0, x1], i) => (
        <g key={label} opacity={i <= b ? 1 : 0.28} style={{ transition: "opacity .5s ease" }}>
          <rect
            x={x0}
            y={130}
            width={x1 - x0 - 8}
            height={340}
            rx={12}
            fill={i === b ? "rgba(251,113,133,.09)" : "rgba(255,255,255,.02)"}
            stroke={i === b ? "rgba(251,113,133,.45)" : "rgba(255,255,255,.07)"}
          />
          <text x={(x0 + x1) / 2 - 3} y={158} textAnchor="middle" fontSize={12} fontWeight={800} letterSpacing={1.2} fill="#fb7185">
            {label}
          </text>
          <text x={(x0 + x1) / 2 - 3} y={176} textAnchor="middle" fontSize={11} fill="#94a3b8">
            {sub}
          </text>
        </g>
      ))}

      <path d={CURVE} fill="none" stroke="rgba(251,113,133,.35)" strokeWidth={3} />
      <path
        d={CURVE}
        fill="none"
        stroke="#fb7185"
        strokeWidth={3.5}
        strokeDasharray={1400}
        strokeDashoffset={1400 - ((b + 1) / MARKS.length) * 1400}
        style={{ transition: "stroke-dashoffset 1s ease" }}
      />
      <line x1={232} y1={452} x2={1072} y2={452} stroke="rgba(148,163,184,.3)" strokeWidth={1.2} />
      <text x={232} y={472} fontSize={10.5} fill="#64748b">
        outbreak begins
      </text>
      <text x={1072} y={472} textAnchor="end" fontSize={10.5} fill="#64748b">
        cases subside
      </text>

      <g transform={`translate(${MARKS[b][0]} ${MARKS[b][1]})`}>
        <g key={b} className="rise">
          <circle r={16} fill="#fb7185" opacity={0.2} />
          <circle r={7} fill="#fb7185" stroke="#04081a" strokeWidth={2} />
        </g>
      </g>

      {[
        "Each aggregation round happens while the outbreak is still growing.",
        "No hospital ever ships a patient scan to anybody.",
      ].map((t, i) => (
        <text key={t} x={STAGE_C.x} y={510 + i * 22} textAnchor="middle" fontSize={12.5} fill="#94a3b8">
          {t}
        </text>
      ))}
    </g>
  );
}

const DISEASES: [string, string][] = [
  ["Lung cancer", "early nodule detection"],
  ["COVID-like disease", "emerging respiratory illness"],
  ["TB & pneumonia", "high-burden screening"],
  ["Other imaging", "brain, cardiac, bone"],
  ["Rare disease", "too few cases in any one site"],
  ["Public health", "population-level signals"],
];

function BeyondPanel({ beat, accent }: { beat: number; accent: string }) {
  const shown = beat >= 1;
  return (
    <g className="fade">
      <rect x={-800} y={-200} width={3200} height={1100} fill="rgba(4,8,24,.95)" />
      <text x={STAGE_C.x} y={88} textAnchor="middle" fontSize={14} fontWeight={800} letterSpacing={0.8} fill={accent}>
        ONE FEDERATED INFRASTRUCTURE — MANY DISEASES
      </text>

      {DISEASES.map(([t, s], i) => {
        const col = i % 3;
        const row = Math.floor(i / 3);
        const x = 208 + col * 300;
        const y = 116 + row * 120;
        return (
          <g
            key={t}
            className={shown ? "rise" : undefined}
            style={{ animationDelay: `${i * 90}ms`, opacity: shown ? undefined : 0.12 }}
          >
            <rect width={288} height={104} rx={14} x={x} y={y} fill="url(#card)" stroke="rgba(251,113,133,.35)" />
            <circle cx={x + 32} cy={y + 36} r={12} fill="none" stroke={accent} strokeWidth={1.8} />
            <circle cx={x + 32} cy={y + 36} r={4.5} fill={accent} />
            <text x={x + 56} y={y + 35} fontSize={16} fontWeight={800} fill="#f1f5f9">
              {t}
            </text>
            <text x={x + 56} y={y + 55} fontSize={11.5} fill="#94a3b8">
              {s}
            </text>
            <text x={x + 20} y={y + 86} fontSize={10.5} fontWeight={700} letterSpacing={0.8} fill="#34d399">
              SAME FEDERATION · SAME PRIVACY
            </text>
          </g>
        );
      })}

      <g transform={`translate(208 366)`}>
        <rect width={888} height={62} rx={14} fill="rgba(255,255,255,.03)" stroke="rgba(255,255,255,.1)" />
        <text x={20} y={26} fontSize={10} fontWeight={700} letterSpacing={1.4} fill="#64748b">
          BUILT ONCE
        </text>
        <text x={20} y={48} fontSize={14} fontWeight={700} fill="#e2e8f0">
          Flower · PyTorch · MONAI · Captum · FastAPI · PostgreSQL · Docker · MLflow
        </text>
      </g>

      {beat >= 2 && (
        <text
          key="tagline"
          className="slam"
          x={STAGE_C.x}
          y={480}
          textAnchor="middle"
          fontSize={25}
          fontWeight={800}
          fill={accent}
        >
          Built for India. Built on privacy. Built for better outcomes.
        </text>
      )}
    </g>
  );
}
