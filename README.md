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
(10 rounds of Flower FedAvg/FedProx, optional SecAgg + differential privacy, ~15 s), and the same
scan re-runs through the federated models.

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
- Round pacing (`PACE_*`) is display-only so an audience can follow; every time on screen is real.
- `public/mvp1-samples/` — six held-out test scans, chosen as clear cases the default run gets right.

## Deploying

Netlify, from `netlify.toml`: `npm run build` → publish `out/`. It is a fully static export, so
there is no server in the request path — hashed assets are served `immutable`, and the HTML is
edge-cached and revalidated on deploy.
