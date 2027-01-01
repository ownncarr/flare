# FLARE — presentation

An animated, narrated walkthrough of **FLARE** (Federated Learning Architecture for Respiratory
Examination): privacy-preserving early lung cancer detection across Indian hospitals.

14 steps in four acts, on a real map of India:

1. **The Setup** — six hospitals join; patient data never leaves.
2. **How It Learns** — local training → encrypted updates → FedAvg → global model → repeat.
3. **In The Clinic** — CT in, risk score, Grad-CAM, radiologist decides.
4. **Beyond Lung Cancer** — the same federation retrained for an outbreak, and for other diseases.

## Running it

```bash
npm install
npm run dev      # http://localhost:3000
npm run build    # static export into out/
```

## Presenting

- `←` `→` step through narration beats, `↑` `↓` jump a whole step, `space` pauses.
- Narration uses the browser's own speech engine. The **Natural** voices (Microsoft Edge on
  Windows) sound best — pick one from the dropdown on the cover screen.
- The deck stops on step 14 rather than looping; the play button becomes **Replay**.

## How it is built

- `app/steps.ts` — all narration and copy. Every step is a list of *beats*; a beat drives the
  spoken line, the on-screen caption and the scene state together, so they can never drift apart.
- `app/scene.tsx` — the whole illustration as one SVG. Motion is SMIL + CSS keyframes; there is no
  animation library.
- `app/india.ts` — **generated**. Real state boundaries, Ramer–Douglas–Peucker simplified and
  projected into the scene's viewBox. Regenerate with:
  ```bash
  node scripts/build-india.mjs path/to/india.geojson
  ```
  Because the projection is shared, city pins are placed from real latitude/longitude.

## MVP 1 — live federation (`/mvp1`)

A Global model and four hospitals (Pune, Mumbai, Delhi, Chennai) train for real on
**NoduleMNIST3D** (lung-nodule CT from LIDC-IDRI, benign vs malignant). Test a scan, press Train
(10 rounds of Flower FedAvg/FedProx, optional SecAgg + differential privacy, ~15 s), then press
a test button to run scans through the federated models. Training does not start testing automatically.

Needs Python 3.12 and Node 22. Two terminals:

```bash
# terminal 1 — backend
cd backend
python -m venv .venv
# Windows: .venv\Scripts\activate        macOS/Linux: source .venv/bin/activate
pip install torch --index-url https://download.pytorch.org/whl/cpu   # CPU PyTorch first
pip install -r requirements.txt
python server.py   # http://localhost:8000 — first boot downloads data + trains baselines (~1 min)

# terminal 2 — frontend (repo root)
npm install
npm run dev        # http://localhost:3000 → MVP 1
```

`python fl.py` (in `backend/`, venv active) is the self-check: timings, before/after AUC, SecAgg == plain mean.
Works on Windows, Linux and Apple-Silicon Macs; Intel Macs are not supported by current PyTorch.

- `backend/fl.py` — the engine. Aggregation, DP and the SecAgg crypto are Flower's own code, run
  in-process (no Ray: it alone costs ~10 s to boot). Baselines are cached in `backend/.cache/`;
  delete `baseline.npz` after changing the model or the hospital split.
- Round pacing (`PACE_*`) is display-only so an audience can follow; training and inference times are measured.
- `public/mvp1-samples/` — six held-out test scans, chosen as clear cases the default run gets right.

## Research evolution demo

After baseline testing, training, and post-training testing, panel 4 unlocks a PDF upload
(maximum 15 MB). Suggested paper: [Federated deep learning for detecting COVID-19 lung abnormalities in CT: a privacy-preserving multinational validation study](https://www.nature.com/articles/s41746-021-00431-6) · Dou et al., npj Digital Medicine (2021).
The paper review and model-update sequence are a **scripted simulation**, independent of PDF content;
the uploaded file is validated but is not parsed or saved. Every PDF runs the same preset.
When progress finishes, press **Test research update** manually. A paced presentation walks through
six scans across five models (about eight seconds), with progress, presentation elapsed time, active
model status, and entries in the shared activity log. Results appear only at completion, in step 3
as a three-way AUC comparison. Step 4 contains upload and test controls.

Baseline and trained metrics remain measured. Research scores are explicitly simulated by closing
20% of the remaining gap to 1.0; no model weights or scan predictions are changed. Repeating the
research test does not compound improvements. Reset clears the workflow; retraining requires a fresh
post-training test. Demo state lives in the backend process and survives page refreshes, not API restarts.

Run the lifecycle checks with `cd backend && .venv/bin/python -m unittest test_research_demo -v`.

## Deploying

Netlify, from `netlify.toml`: `npm run build` → publish `out/`. It is a fully static export, so
there is no server in the request path — hashed assets are served `immutable`, and the HTML is
edge-cached and revalidated on deploy.
