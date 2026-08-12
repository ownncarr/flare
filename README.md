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

## Deploying

Netlify, from `netlify.toml`: `npm run build` → publish `out/`. It is a fully static export, so
there is no server in the request path — hashed assets are served `immutable`, and the HTML is
edge-cached and revalidated on deploy.
