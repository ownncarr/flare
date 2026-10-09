"""Build docs/FLARE-MVP1-Technical-Overview.pdf.

Run:  uv run --no-project --with reportlab python docs/build_mvp1_pdf.py
Every figure below was measured by backend/fl.py on 2026-10-09 (seeded run, pacing off).
"""

from pathlib import Path

from reportlab.graphics.shapes import Drawing, Line, PolyLine, Polygon, Rect, String
from reportlab.lib import colors
from reportlab.lib.enums import TA_CENTER
from reportlab.lib.pagesizes import A4
from reportlab.lib.styles import ParagraphStyle
from reportlab.lib.units import mm
from reportlab.pdfbase import pdfmetrics
from reportlab.pdfbase.ttfonts import TTFont
from reportlab.platypus import (
    KeepTogether,
    PageBreak,
    Paragraph,
    SimpleDocTemplate,
    Spacer,
    Table,
    TableStyle,
)

OUT = Path(__file__).with_name("FLARE-MVP1-Technical-Overview.pdf")
FONTS = Path("C:/Windows/Fonts")
pdfmetrics.registerFont(TTFont("Arial", str(FONTS / "arial.ttf")))
pdfmetrics.registerFont(TTFont("Arial-Bold", str(FONTS / "arialbd.ttf")))
pdfmetrics.registerFont(TTFont("Arial-Italic", str(FONTS / "ariali.ttf")))
pdfmetrics.registerFont(TTFont("Mono", str(FONTS / "consola.ttf")))
pdfmetrics.registerFontFamily("Arial", normal="Arial", bold="Arial-Bold", italic="Arial-Italic")

INK = colors.HexColor("#0f172a")
MUTED = colors.HexColor("#475569")
SKY = colors.HexColor("#0284c7")
SKY_BG = colors.HexColor("#e0f2fe")
GREEN = colors.HexColor("#059669")
GREEN_BG = colors.HexColor("#d1fae5")
AMBER_BG = colors.HexColor("#fef3c7")
ROSE = colors.HexColor("#e11d48")
LINE = colors.HexColor("#cbd5e1")
HEAD_BG = colors.HexColor("#f1f5f9")

base = dict(fontName="Arial", textColor=INK)
S = {
    "title": ParagraphStyle("title", fontName="Arial-Bold", fontSize=30, leading=36, textColor=INK),
    "subtitle": ParagraphStyle("subtitle", fontName="Arial", fontSize=14, leading=19, textColor=MUTED),
    "h1": ParagraphStyle("h1", fontName="Arial-Bold", fontSize=17, leading=22, textColor=SKY, spaceBefore=4, spaceAfter=8),
    "h2": ParagraphStyle("h2", fontName="Arial-Bold", fontSize=12, leading=16, textColor=INK, spaceBefore=10, spaceAfter=4),
    "body": ParagraphStyle("body", fontSize=10, leading=14.5, spaceAfter=6, **base),
    "small": ParagraphStyle("small", fontSize=8.5, leading=11.5, textColor=MUTED, fontName="Arial"),
    "cell": ParagraphStyle("cell", fontSize=8.8, leading=11.5, **base),
    "cellb": ParagraphStyle("cellb", fontSize=8.8, leading=11.5, fontName="Arial-Bold", textColor=INK),
    "mono": ParagraphStyle("mono", fontName="Mono", fontSize=8.5, leading=11.5, textColor=INK),
    "bullet": ParagraphStyle("bullet", fontSize=10, leading=14, leftIndent=12, bulletIndent=2, spaceAfter=2, **base),
    "callout": ParagraphStyle("callout", fontSize=10, leading=14.5, **base),
}


def P(text, style="body"):
    return Paragraph(text, S[style])


def bullets(items):
    return [Paragraph(t, S["bullet"], bulletText="•") for t in items]


def table(rows, widths, header=True, zebra=True, align_right_from=None):
    data = [[c if not isinstance(c, str) else Paragraph(c, S["cellb" if (header and i == 0) else "cell"]) for c in r] for i, r in enumerate(rows)]
    t = Table(data, colWidths=widths, repeatRows=1 if header else 0)
    st = [
        ("GRID", (0, 0), (-1, -1), 0.4, LINE),
        ("VALIGN", (0, 0), (-1, -1), "TOP"),
        ("TOPPADDING", (0, 0), (-1, -1), 3.5),
        ("BOTTOMPADDING", (0, 0), (-1, -1), 3.5),
        ("LEFTPADDING", (0, 0), (-1, -1), 5),
        ("RIGHTPADDING", (0, 0), (-1, -1), 5),
    ]
    if header:
        st.append(("BACKGROUND", (0, 0), (-1, 0), HEAD_BG))
    if zebra:
        for i in range(2 if header else 1, len(rows), 2):
            st.append(("BACKGROUND", (0, i), (-1, i), colors.HexColor("#fafcff")))
    t.setStyle(TableStyle(st))
    return t


def callout(text, bg=SKY_BG, border=SKY):
    t = Table([[Paragraph(text, S["callout"])]], colWidths=[170 * mm])
    t.setStyle(
        TableStyle(
            [
                ("BACKGROUND", (0, 0), (-1, -1), bg),
                ("LINEBEFORE", (0, 0), (0, -1), 3, border),
                ("LEFTPADDING", (0, 0), (-1, -1), 9),
                ("RIGHTPADDING", (0, 0), (-1, -1), 9),
                ("TOPPADDING", (0, 0), (-1, -1), 7),
                ("BOTTOMPADDING", (0, 0), (-1, -1), 7),
            ]
        )
    )
    return t


# ---------------------------------------------------------------------------- figures


def box(d, x, y, w, h, title, lines=(), fill=colors.white, stroke=SKY, title_color=INK):
    d.add(Rect(x, y, w, h, rx=5, ry=5, fillColor=fill, strokeColor=stroke, strokeWidth=1.1))
    d.add(String(x + 7, y + h - 14, title, fontName="Arial-Bold", fontSize=9.5, fillColor=title_color))
    for i, ln in enumerate(lines):
        d.add(String(x + 7, y + h - 27 - i * 10.5, ln, fontName="Arial", fontSize=7.6, fillColor=MUTED))


def arrow(d, x1, y1, x2, y2, color=SKY, label=None, dash=None, lx=0, ly=0):
    d.add(Line(x1, y1, x2, y2, strokeColor=color, strokeWidth=1.2, strokeDashArray=dash))
    import math

    a = math.atan2(y2 - y1, x2 - x1)
    s = 5
    p1 = (x2 - s * math.cos(a - 0.45), y2 - s * math.sin(a - 0.45))
    p2 = (x2 - s * math.cos(a + 0.45), y2 - s * math.sin(a + 0.45))
    d.add(Polygon([x2, y2, *p1, *p2], fillColor=color, strokeColor=color))
    if label:
        d.add(String((x1 + x2) / 2 + lx, (y1 + y2) / 2 + ly, label, fontName="Arial", fontSize=7, fillColor=color))


def architecture():
    W, H = 170 * mm, 128 * mm
    d = Drawing(W, H)
    # browser
    box(d, 0, H - 52, W, 48, "Browser — Next.js 16 / React 19   (localhost:3000/mvp1)",
        ["Global card + 4 hospital cards · staged “Analysing…” reveal · activity log · stopwatch",
         "Test scan / Test all 6 · Train (FedAvg | FedProx, SecAgg, DP) · Before → after panel · All test scans grid"],
        fill=colors.HexColor("#f8fafc"), stroke=colors.HexColor("#94a3b8"))
    arrow(d, W / 2 - 40, H - 52, W / 2 - 40, H - 76, label="HTTP + JSON (poll 300 ms while training)", lx=6, ly=-2)
    arrow(d, W / 2 + 140, H - 76, W / 2 + 140, H - 52, color=MUTED, label="state, predictions, timings", lx=6, ly=-2)
    # api
    box(d, 0, H - 118, W, 42, "FastAPI server — backend/server.py   (localhost:8000)",
        ["GET /state · POST /predict (.npy upload, validated) · POST /evaluate · POST /train (background thread) · POST /reset"],
        fill=SKY_BG)
    arrow(d, W / 2, H - 118, W / 2, H - 136)
    # engine frame
    ey, eh = 4, H - 140
    d.add(Rect(0, ey, W, eh, rx=6, ry=6, fillColor=None, strokeColor=SKY, strokeWidth=0.8, strokeDashArray=[3, 2]))
    d.add(String(7, ey + eh - 12, "Federation engine — backend/fl.py  (one Python process; Flower 1.39 + PyTorch 2.14, CPU)",
                 fontName="Arial-Bold", fontSize=8.5, fillColor=SKY))
    gw = 150
    gx = (W - gw) / 2
    gy = ey + eh - 66
    box(d, gx, gy, gw, 46, "Σ  Global model (server)",
        ["no patient data · FedAvg / FedProx", "SecAgg unmasking · DP noise · eval"], fill=colors.white)
    hw = (W - 14 - 3 * 8) / 4
    names = [("Pune", "90 scans · 45% malignant"), ("Mumbai", "380 scans · 22% malignant"),
             ("Delhi", "500 scans · 18% malignant"), ("Chennai", "160 scans · 35% malignant")]
    hy = ey + 30
    for i, (n, sub) in enumerate(names):
        x = 7 + i * (hw + 8)
        box(d, x, hy, hw, 40, f"{n} (client)", [sub, "local training only"], stroke=GREEN, fill=colors.white)
        cx = x + hw / 2
        gp = gx + 22 + i * (gw - 44) / 3  # each hospital lands on its own point of the global box
        arrow(d, gp - 5, gy, cx - 7, hy + 40, color=SKY, dash=[2, 2])
        arrow(d, cx + 7, hy + 40, gp + 5, gy, color=GREEN)
    d.add(String(7, ey + 18, "↓ global weights broadcast (69 KB)      ↑ weight updates only — masked (SecAgg), optionally clipped (DP)",
                 fontName="Arial", fontSize=7.4, fillColor=MUTED))
    d.add(String(7, ey + 7, "Scans never leave a hospital's data partition. Data: NoduleMNIST3D (LIDC-IDRI), cached in backend/.cache/",
                 fontName="Arial", fontSize=7.4, fillColor=MUTED))
    return d


def auc_chart(series):
    W, H = 170 * mm, 62 * mm
    d = Drawing(W, H)
    left, bottom, pw, ph = 30, 22, W - 185, H - 40
    lo, hi = 0.55, 0.85
    y = lambda a: bottom + (a - lo) / (hi - lo) * ph  # noqa: E731
    x = lambda r: left + r / 10 * pw  # noqa: E731
    for a in (0.6, 0.7, 0.8):
        d.add(Line(left, y(a), left + pw, y(a), strokeColor=LINE, strokeWidth=0.5))
        d.add(String(left - 4, y(a) - 3, f"{a:.1f}", fontName="Arial", fontSize=7, fillColor=MUTED, textAnchor="end"))
    for r in range(0, 11, 2):
        d.add(String(x(r), bottom - 11, str(r), fontName="Arial", fontSize=7, fillColor=MUTED, textAnchor="middle"))
    d.add(String(left + pw / 2, 2, "round (0 = untrained global model)", fontName="Arial", fontSize=7.5, fillColor=MUTED, textAnchor="middle"))
    d.add(String(left - 4, bottom + ph + 8, "AUC", fontName="Arial-Bold", fontSize=7.5, fillColor=MUTED, textAnchor="end"))
    for i, (label, pts, col) in enumerate(series):
        d.add(PolyLine([v for r, a in pts for v in (x(r), y(a))], strokeColor=col, strokeWidth=1.6))
        lx, ly = left + pw + 14, bottom + ph - 6 - i * 13
        d.add(Line(lx, ly + 3, lx + 14, ly + 3, strokeColor=col, strokeWidth=2))
        d.add(String(lx + 18, ly, f"{label} → {pts[-1][1]:.3f}", fontName="Arial", fontSize=7.5, fillColor=INK))
    return d


# ---------------------------------------------------------------------------- content

ROUNDS_SECAGG = [0.688, 0.726, 0.715, 0.716, 0.741, 0.762, 0.776, 0.792, 0.801, 0.807]
ROUNDS_PLAIN = [0.688, 0.723, 0.712, 0.719, 0.743, 0.761, 0.784, 0.788, 0.806, 0.816]
ROUNDS_DP = [0.69, 0.746, 0.737, 0.737, 0.736, 0.741, 0.756, 0.764, 0.801, 0.797]


def series(rs):
    return [(0, 0.603)] + [(i + 1, a) for i, a in enumerate(rs)]


def page_deco(canvas, doc):
    canvas.saveState()
    canvas.setFont("Arial", 7.5)
    canvas.setFillColor(MUTED)
    canvas.drawString(20 * mm, 12 * mm, "FLARE · MVP 1 technical overview")
    canvas.drawRightString(190 * mm, 12 * mm, f"Page {doc.page}")
    canvas.setStrokeColor(LINE)
    canvas.line(20 * mm, 15 * mm, 190 * mm, 15 * mm)
    canvas.restoreState()


def cover(canvas, doc):
    canvas.saveState()
    canvas.setFillColor(colors.HexColor("#04081a"))
    canvas.rect(0, A4[1] - 92 * mm, A4[0], 92 * mm, fill=1, stroke=0)
    canvas.setFillColor(colors.HexColor("#38bdf8"))
    canvas.setFont("Arial-Bold", 9)
    canvas.drawString(20 * mm, A4[1] - 26 * mm, "MIT SCHOOL OF COMPUTING  ·  PROJECT FLARE")
    canvas.setFillColor(colors.white)
    canvas.setFont("Arial-Bold", 40)
    canvas.drawString(20 * mm, A4[1] - 48 * mm, "FLARE  MVP 1")
    canvas.setFont("Arial", 15)
    canvas.setFillColor(colors.HexColor("#cbd5e1"))
    canvas.drawString(20 * mm, A4[1] - 60 * mm, "Live federated learning for lung-nodule malignancy —")
    canvas.drawString(20 * mm, A4[1] - 67 * mm, "architecture, models, data, and the road to a working system")
    canvas.setFont("Arial", 9)
    canvas.setFillColor(colors.HexColor("#94a3b8"))
    canvas.drawString(20 * mm, A4[1] - 82 * mm, "Technical overview  ·  9 October 2026  ·  Federated Learning Architecture for Respiratory Examination")
    canvas.restoreState()
    page_deco(canvas, doc)


story = []
story += [Spacer(1, 88 * mm)]
story += [P("At a glance", "h1")]
story += [
    P("MVP 1 is a working, live demonstration of <b>federated learning (FL)</b> for lung-nodule malignancy "
      "assessment. A <b>Global model</b> and four simulated hospitals — <b>Pune, Mumbai, Delhi and Chennai</b> — "
      "train a shared 3D convolutional neural network on <b>real CT data</b> without any hospital's scans ever "
      "leaving its own partition. Only model weights move, they can be masked by secure aggregation, and they "
      "can be clipped and noised for differential privacy."),
]
story += [
    table(
        [
            ["What", "Measured result (seeded run, 9 Oct 2026)"],
            ["Global model, test-set AUC", "<b>0.603 → 0.807</b> after 10 FedAvg rounds with SecAgg (0.816 without SecAgg; 0.797 with SecAgg + DP + FedProx)"],
            ["Smallest hospital (Pune, 90 scans)", "AUC 0.756 → 0.799, accuracy 0.600 → 0.765 — it never sees another hospital's scan"],
            ["Six demo scans × five models", "17 / 30 correct before training → 29 / 30 after"],
            ["Training time", "10 rounds in 7–12 s of CPU compute on a laptop (no GPU); ~4 ms per scan per model at inference"],
            ["Test set", "310 held-out CT nodules, never used for training by any model"],
        ],
        [52 * mm, 118 * mm],
    ),
    Spacer(1, 8),
    callout(
        "<b>What is real and what is simulated.</b> The CT data, the training, the federated averaging, the "
        "secure-aggregation cryptography, the differential-privacy mechanism, the evaluation and every timing on "
        "screen are real. What is simulated: the four hospitals are <i>partitions</i> of a public US dataset given "
        "Indian city names, and all five parties run in one process on one PC, so weights are passed in memory, "
        "not over a network. Section 7 lists every simplification.",
        AMBER_BG, colors.HexColor("#d97706"),
    ),
    PageBreak(),
]

# 1 — architecture
story += [P("1. Architecture", "h1")]
story += [
    P("MVP 1 has three layers. The browser renders the federation and drives it; a small FastAPI server "
      "exposes five endpoints; the federation engine holds the five models and runs training in a background "
      "thread so the UI can watch it live."),
    architecture(),
    Spacer(1, 6),
    table(
        [
            ["Layer", "Technology", "Responsibility"],
            ["UI", "Next.js 16, React 19, Tailwind 4, TypeScript", "Cards for the Global model and each hospital; live status, per-task timings, activity log; test-scan upload; before/after comparison"],
            ["API", "FastAPI + Uvicorn (Python 3.12)", "Validates uploads (≤1 MB, .npy, 28×28×28, finite, no pickles); runs inference; starts training on a thread; one training at a time (lock)"],
            ["Engine", "Flower 1.39, PyTorch 2.14 (CPU), NumPy", "Data partitioning, local training, FedAvg/FedProx aggregation, SecAgg masking, DP clipping and noise, evaluation, event log"],
            ["Data", "MedMNIST 3.0 — NoduleMNIST3D", "Downloaded once to backend/.cache/; hospital baselines cached in baseline.npz"],
        ],
        [18 * mm, 52 * mm, 100 * mm],
    ),
    P("Why no Ray? Flower's usual simulation engine starts a Ray cluster, which alone costs about 10 seconds. "
      "The whole demo has a two-minute budget, so MVP 1 calls Flower's strategy and crypto code directly "
      "in-process. The aggregation maths is Flower's; only the message transport is skipped.", "small"),
    PageBreak(),
]

# 2 — dataset
story += [P("2. Dataset — NoduleMNIST3D", "h1")]
story += [
    P("<b>Source.</b> NoduleMNIST3D is part of the MedMNIST v2 benchmark (Yang et al., <i>Scientific Data</i> 2023). "
      "It is derived from <b>LIDC-IDRI</b>, a public archive of thoracic CT scans from roughly 1,000 patients "
      "collected at US academic centres, in which four radiologists annotated every lung nodule."),
    P("<b>Sample.</b> Each sample is a 28 × 28 × 28 voxel crop centred on one nodule, grey-scale 0–255. "
      "<b>Label:</b> benign (0) or malignant (1), derived from the radiologists' mean malignancy rating "
      "(nodules rated exactly 'indeterminate' are excluded). The labels are expert ratings, not biopsy results — "
      "the right phrase is <i>radiologist-rated malignancy</i>."),
    table(
        [
            ["Split", "Volumes", "Use in MVP 1"],
            ["Train", "1,158", "1,130 are partitioned across the four hospitals (below); 28 unused"],
            ["Validation", "165", "Not used"],
            ["Test", "310 (64 malignant, 246 benign)", "Held out. All AUC/accuracy figures; the six demo scans are drawn from here"],
        ],
        [28 * mm, 52 * mm, 90 * mm],
    ),
    P("Hospital partitions (non-IID by design)", "h2"),
    P("Real hospitals differ in size and case mix, and federated learning has to cope with that ('non-IID' data). "
      "MVP 1 reproduces it deliberately with a fixed seed:"),
    table(
        [
            ["Hospital", "Training scans", "Malignant", "Share", "Role in the story"],
            ["Pune", "90", "40", "45%", "Small referral centre — too little data alone"],
            ["Mumbai", "380", "84", "22%", "Mid-size"],
            ["Delhi", "500", "90", "18%", "Largest — gains least from federation"],
            ["Chennai", "160", "56", "35%", "Small, skewed toward malignant"],
            ["Global", "0", "—", "—", "Server: owns no data at all"],
        ],
        [24 * mm, 28 * mm, 22 * mm, 16 * mm, 80 * mm],
    ),
    Spacer(1, 6),
    P("<b>Demo scans.</b> Six held-out test volumes (3 benign, 3 malignant) ship in <font name='Mono'>public/mvp1-samples/</font>. "
      "They were chosen as clear cases that the default federated run classifies correctly, so the live demo is "
      "readable; the unbiased measure is always the 310-scan test-set AUC. When an uploaded file matches a "
      "test volume byte-for-byte, the UI shows its true diagnosis.", "small"),
    PageBreak(),
]

# 3 — model
story += [P("3. Model", "h1")]
story += [
    P("All five parties use the same compact 3D convolutional neural network (CNN), written in PyTorch. "
      "It has <b>17,730 parameters (69 KB as float32)</b>, small enough that one federated round across four "
      "hospitals takes well under a second of CPU time."),
    table(
        [
            ["#", "Layer", "Output shape", "Parameters"],
            ["0", "Input: one nodule crop", "1 × 28 × 28 × 28", "—"],
            ["1", "Average-pool 2× (downsample)", "1 × 14 × 14 × 14", "0"],
            ["2", "Conv3d 3×3×3, 1→8 · GroupNorm(8) · ReLU · MaxPool 2×", "8 × 7 × 7 × 7", "224 + 16"],
            ["3", "Conv3d 3×3×3, 8→16 · GroupNorm(8) · ReLU · MaxPool 2×", "16 × 3 × 3 × 3", "3,472 + 32"],
            ["4", "Conv3d 3×3×3, 16→32 · GroupNorm(8) · ReLU", "32 × 3 × 3 × 3", "13,856 + 64"],
            ["5", "Global average pool", "32", "0"],
            ["6", "Linear 32→2 · softmax", "P(benign), P(malignant)", "66"],
            ["", "<b>Total</b>", "", "<b>17,730</b>"],
        ],
        [8 * mm, 92 * mm, 40 * mm, 30 * mm],
    ),
    P("Design decisions, each measured", "h2"),
    *bullets([
        "<b>Downsample to 14³ first.</b> Compared with full 28³ input, this was 10× faster per epoch (0.56 s vs 5.7 s on "
        "the full training set) and, on this data, more accurate: centralised AUC 0.876 vs 0.800 after 8 epochs.",
        "<b>GroupNorm, not BatchNorm.</b> BatchNorm keeps running statistics that do not average meaningfully across "
        "hospitals with different case mixes; GroupNorm has no such state, so FedAvg stays well-defined.",
        "<b>Class-weighted cross-entropy.</b> Only ~20% of nodules are malignant, so the loss is weighted per hospital to "
        "stop 'always benign' from being a free win.",
        "<b>Augmentation:</b> random flips along each of the three axes. <b>Optimiser:</b> Adam, learning rate 5×10<super>-3</super>, batch 32.",
    ]),
    P("Training schedule", "h2"),
    table(
        [
            ["Stage", "What happens", "Epochs"],
            ["Hospital baseline", "Each hospital trains alone, from the same random initialisation, on its own scans", "12"],
            ["Global baseline", "Untrained random weights — the server owns no data (test AUC 0.603)", "0"],
            ["Federated round (×10)", "Each hospital starts from the current global model and trains on its own scans", "1 per round"],
            ["Personalisation", "Each hospital fine-tunes the final global model on its own scans", "1"],
        ],
        [36 * mm, 110 * mm, 24 * mm],
    ),
    PageBreak(),
]

# 4 — federated pipeline
story += [P("4. One federated round, step by step", "h1")]
story += [
    table(
        [
            ["Step", "Who", "Operation", "Implementation"],
            ["1", "Global", "Broadcast global weights w<sub>t</sub> (69 KB) to all four hospitals", "in-memory copy"],
            ["2", "Each hospital k", "Train one epoch on local data → w<sub>k</sub>. With FedProx, the loss adds (μ/2)·||w − w<sub>t</sub>||<super>2</super>, μ = 0.01", "PyTorch; Flower FedProx strategy"],
            ["3", "Each hospital k", "DP (optional): clip the update w<sub>k</sub> − w<sub>t</sub> to L2 norm ≤ 1.0", "flwr compute_clip_model_update"],
            ["4", "Each hospital k", "SecAgg (optional): quantise the update, scale by n<sub>k</sub>, add pairwise masks", "flwr quantize, ECDH keys, pseudo_rand_gen"],
            ["5", "Global", "Aggregate: w<sub>t+1</sub> = Σ<sub>k</sub> (n<sub>k</sub> / n) · w<sub>k</sub> (FedAvg, weighted by scan count n<sub>k</sub>)", "flwr FedAvg.aggregate_fit, or masked sum"],
            ["6", "Global", "DP (optional): add Gaussian noise, σ = 0.05 × 1.0 / 4", "flwr add_gaussian_noise_to_params"],
            ["7", "Global", "Evaluate w<sub>t+1</sub> on the 310 test scans → AUC, accuracy, sensitivity, specificity", "rank-sum AUC (NumPy)"],
        ],
        [13 * mm, 23 * mm, 85 * mm, 49 * mm],
    ),
    P("Secure aggregation (SecAgg)", "h2"),
    P("Every pair of hospitals (i, j) derives a shared secret with elliptic-curve Diffie–Hellman (ECDH) and HKDF, "
      "using Flower's own primitives. Both expand the secret into the same pseudo-random mask. Hospital i adds the "
      "mask, hospital j subtracts it, all modulo 2<super>31</super>. The server therefore only ever holds vectors that look random; "
      "when it adds all four, every mask cancels and only Σ n<sub>k</sub>·Δ<sub>k</sub> remains — the weighted sum, "
      "never one hospital's update. A built-in check confirms the secure sum equals the plain weighted mean to "
      "within quantisation error (&lt; 10<super>-3</super>)."),
    P("Differential privacy (DP)", "h2"),
    P("Updates are clipped to an L2 norm of 1.0 and the aggregate receives Gaussian noise. The clip is genuinely active: "
      "measured update norms are 1.1–3.6 per round. The noise multiplier (0.05) is deliberately small so accuracy "
      "survives a ten-round demo; it demonstrates the mechanism but does <b>not</b> provide a meaningful formal "
      "privacy guarantee (ε). A production system needs privacy accounting — see Section 8."),
    P("Determinism", "h2"),
    P("Initial weights, data shuffling, SecAgg's stochastic rounding and DP noise are all seeded, so the same options "
      "always produce the same result — useful for rehearsing a presentation. The only variation is in timings."),
    PageBreak(),
]

# 5 — results
story += [P("5. Results", "h1")]
story += [
    P("Global model AUC per round (test set, 310 scans)", "h2"),
    auc_chart([
        ("FedAvg", series(ROUNDS_PLAIN), SKY),
        ("FedAvg + SecAgg", series(ROUNDS_SECAGG), GREEN),
        ("FedProx + SecAgg + DP", series(ROUNDS_DP), ROSE),
    ]),
    P("Before → after, default settings (FedAvg + SecAgg)", "h2"),
    table(
        [
            ["Model", "AUC before", "AUC after", "Accuracy before → after", "Sensitivity after", "Specificity after"],
            ["Global", "0.603", "<b>0.807</b>", "0.235 → 0.781", "0.734", "0.793"],
            ["Pune (90)", "0.756", "<b>0.799</b>", "0.600 → 0.765", "0.641", "0.797"],
            ["Mumbai (380)", "0.798", "<b>0.829</b>", "0.626 → 0.723", "0.812", "0.699"],
            ["Delhi (500)", "0.810", "0.798", "0.823 → 0.758", "0.688", "0.776"],
            ["Chennai (160)", "0.713", "<b>0.811</b>", "0.761 → 0.677", "0.828", "0.638"],
        ],
        [26 * mm, 22 * mm, 22 * mm, 40 * mm, 30 * mm, 30 * mm],
    ),
    Spacer(1, 6),
    P("How to read these numbers", "h2"),
    *bullets([
        "<b>AUC</b> is the probability that a random malignant nodule scores higher than a random benign one: 0.5 is a "
        "coin flip, 1.0 is perfect. It is threshold-free, so it is the headline metric.",
        "<b>Small hospitals gain most.</b> Pune and Chennai improve substantially; Delhi, already the largest, is roughly "
        "unchanged — the expected pattern for federated learning, and an honest one to present.",
        "<b>Accuracy alone misleads here.</b> With 79% benign scans, 'always benign' scores 0.79 accuracy. The untrained "
        "global model's 0.235 accuracy (it calls almost everything malignant) is why AUC is preferred.",
        "<b>Privacy costs little.</b> SecAgg changes AUC by under 0.01 (quantisation); adding DP and FedProx costs about 0.02.",
        "<b>Ceiling for comparison.</b> Training the same network centrally on all 1,158 scans reached AUC 0.876 in 8 epochs. "
        "Ten federated rounds reach 0.81; more rounds would likely narrow the gap.",
    ]),
    PageBreak(),
]

# 6 — the live demo
story += [P("6. The live demo and its API", "h1")]
story += [
    table(
        [
            ["Endpoint", "Purpose"],
            ["GET /state", "Phase (baseline / training / trained), round, per-entity status and counters, per-round metrics, the last 80 log events"],
            ["POST /predict", "Upload one .npy volume → malignancy probability from each of the 5 models, real per-model inference time, true label if it is a test scan"],
            ["POST /evaluate", "Score the 5 current models on the 310 test scans on demand (≈0.8–1 s); the UI calls it each time a scan is tested"],
            ["POST /train", "Start 10 federated rounds on a background thread with the chosen options; rejects a second concurrent run"],
            ["POST /reset", "Restore the cached hospital baselines and the untrained global model"],
        ],
        [30 * mm, 140 * mm],
    ),
    P("Presentation flow (fits in about one minute)", "h2"),
    table(
        [
            ["Step", "On screen", "Time"],
            ["Test all 6 · baseline", "Each scan in turn: the five cards show 'Analysing…', then reveal; the grid fills; before-AUC is recorded", "≈ 15–20 s"],
            ["Train", "Status chips, per-task times, loss, KB sent, activity log, AUC curve — all updating live", "≈ 15 s"],
            ["Automatic re-test", "The same six scans re-run through the trained models; before → after appears everywhere", "≈ 15–20 s"],
        ],
        [36 * mm, 110 * mm, 24 * mm],
    ),
    P("Honesty rules built into the UI", "h2"),
    *bullets([
        "Nothing is precomputed for display: 'before' figures exist only if a scan was tested before training, and "
        "test-set AUC is computed at the moment of testing.",
        "Every millisecond shown is measured with a high-resolution timer. Short pauses are added between steps so "
        "an audience can follow; the log reports them separately (e.g. '12.5 s compute + 4.8 s presentation pacing').",
        "The staged 'Analysing…' reveal is visual only and is labelled as such in this document; the inference time "
        "next to each answer is real (≈ 3–20 ms).",
        "Probabilities within 5 points of 50% are shown as UNSURE rather than scored right or wrong.",
    ]),
    PageBreak(),
]

# 7 — limitations
story += [P("7. Limitations — what MVP 1 is not", "h1")]
story += [
    table(
        [
            ["Area", "MVP 1", "Consequence"],
            ["Hospitals", "Four partitions of a public US dataset, named after Indian cities", "No claim about Indian patient populations or scanners"],
            ["Distribution", "All five parties in one process; weights passed in memory", "SecAgg's guarantee rests on code separation, not on separate machines; no TLS"],
            ["Input", "Pre-cropped 28³ nodule volumes", "Cannot read a full CT study; nodule detection is not implemented"],
            ["Labels", "Radiologist malignancy ratings", "Not histopathology-confirmed ground truth"],
            ["Model", "17.7k-parameter CNN, 10 rounds", "Below the 0.876 centralised ceiling; not clinically validated"],
            ["SecAgg", "Pairwise masking without Shamir secret-sharing", "No recovery if a hospital drops out mid-round"],
            ["DP", "Noise multiplier 0.05, no accounting", "Mechanism only; no formal ε guarantee"],
            ["Explainability", "None in MVP 1", "Grad-CAM (shown in the story deck) is future work"],
        ],
        [26 * mm, 66 * mm, 78 * mm],
    ),
    Spacer(1, 8),
    callout(
        "<b>Not a medical device.</b> MVP 1 is a research and teaching prototype. Its outputs must not be used for "
        "any clinical decision.", colors.HexColor("#ffe4e6"), ROSE,
    ),
    Spacer(1, 14),
    P("Reproduce: <font name='Mono'>cd backend · uv venv --python 3.12 .venv · uv pip install -r requirements.txt · "
      "python server.py</font> (first boot downloads the data and trains the baselines), then "
      "<font name='Mono'>npm run dev</font> and open /mvp1. <font name='Mono'>python fl.py</font> re-runs the self-check "
      "that produced the figures in this document.", "small"),
    PageBreak(),
]

# 8 — roadmap
story += [P("8. From MVP 1 to a working system", "h1")]
story += [
    P("MVP 1 was built so that each of its parts maps onto a production counterpart. The engine's loop is already "
      "the shape of a Flower <i>ServerApp</i>, the local <font name='Mono'>train()</font> is the shape of a Flower "
      "<i>ClientApp</i>, and the strategies and crypto are Flower's own — so moving to real machines is a change of "
      "transport, not a rewrite."),
    table(
        [
            ["MVP 1 component", "Becomes, in the full system"],
            ["Federation.train() loop", "Flower ServerApp running on a SuperLink (central server, gRPC)"],
            ["train() per hospital", "Flower ClientApp on a SuperNode inside each hospital's network, in Docker"],
            ["In-memory weight passing", "gRPC with mutual TLS and per-node authentication keys"],
            ["Pairwise-mask SecAgg", "Flower SecAggPlusWorkflow + secaggplus_mod (Shamir shares, dropout-tolerant)"],
            ["Fixed DP noise", "DP-SGD with a privacy accountant (e.g. Opacus) and a reported ε budget"],
            ["Event log + status chips", "Telemetry and monitoring dashboard (per-node health, round latency, drift)"],
            ["/evaluate on a fixed test set", "Federated evaluation on each hospital's held-out data + a locked external test set"],
            ["baseline.npz cache", "Model registry with versioning, approval gates and rollback (e.g. MLflow)"],
        ],
        [62 * mm, 108 * mm],
    ),
    P("Phased roadmap", "h2"),
    table(
        [
            ["Phase", "Goal", "Key work"],
            ["MVP 2 — real distribution", "Same model, real network", "Flower SuperLink + 4 SuperNodes on separate machines/VMs; mTLS; SecAgg+ with dropout; node dashboards"],
            ["MVP 3 — real scans", "Read full CT studies", "DICOM ingestion from PACS (pydicom, SimpleITK); preprocessing; a nodule-detection model (e.g. MONAI RetinaNet trained on LUNA16) feeding the classifier"],
            ["MVP 4 — clinical-grade model", "Higher accuracy, explainable", "MONAI 3D ResNet/DenseNet with pretraining; FedProx/FedAdam tuning; Grad-CAM overlays; calibrated risk scores"],
            ["Pilot", "Two or three partner hospitals", "Ethics approval and data-use agreements; consent aligned with ABDM/ABHA; compliance with India's DPDP Act 2023; on-premise nodes"],
            ["Validation & regulation", "Evidence for clinical use", "Retrospective then prospective study with radiologists; software-as-a-medical-device pathway under CDSCO (Medical Devices Rules 2017)"],
            ["Scale", "A national federation", "Client sampling for many hospitals, asynchronous rounds, model governance, extension to TB, pneumonia and outbreak response (as in the story deck)"],
        ],
        [36 * mm, 38 * mm, 96 * mm],
    ),
    P("Why MVP 1 is a sound foundation", "h2"),
    *bullets([
        "<b>The hard parts are real already:</b> non-IID data, weighted aggregation, secure aggregation, DP clipping, "
        "personalisation and honest evaluation all run today, with measured results.",
        "<b>Standard building blocks:</b> Flower and PyTorch are what production FL deployments use; there is no "
        "bespoke framework to throw away.",
        "<b>Measured, not assumed:</b> every design choice in Section 3 was benchmarked, and the evaluation harness "
        "(held-out test set, AUC, before/after) carries straight into later phases.",
        "<b>Explainable to non-specialists:</b> the live UI shows each party's work as it happens, which is how the "
        "system will need to be explained to hospital partners and ethics committees.",
    ]),
]

doc = SimpleDocTemplate(
    str(OUT), pagesize=A4, leftMargin=20 * mm, rightMargin=20 * mm, topMargin=18 * mm, bottomMargin=22 * mm,
    title="FLARE MVP 1 — Technical Overview", author="FLARE project", subject="Federated learning MVP: architecture, model, data, roadmap",
)
doc.build(story, onFirstPage=cover, onLaterPages=page_deco)
print("wrote", OUT)
