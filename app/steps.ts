export type StepId =
  | "join"
  | "local"
  | "train"
  | "upload"
  | "aggregate"
  | "return"
  | "rounds"
  | "predict"
  | "explain"
  | "decide"
  | "outbreak"
  | "pivot"
  | "timeline"
  | "beyond";

export type ActId = "setup" | "learn" | "clinic" | "beyond";

/** Each act gets its own colour, so a change of act is unmissable. */
export const ACTS: Record<ActId, { n: string; name: string; accent: string; soft: string }> = {
  setup: { n: "ACT I", name: "The Setup", accent: "#fbbf24", soft: "rgba(251,191,36,.14)" },
  learn: { n: "ACT II", name: "How It Learns", accent: "#38bdf8", soft: "rgba(56,189,248,.14)" },
  clinic: { n: "ACT III", name: "In The Clinic", accent: "#34d399", soft: "rgba(52,211,153,.14)" },
  beyond: { n: "ACT IV", name: "Beyond Lung Cancer", accent: "#fb7185", soft: "rgba(251,113,133,.14)" },
};

/** say = spoken narration, cap = the short line burned on screen. */
export type Beat = { say: string; cap: string };

export type Step = {
  id: StepId;
  act: ActId;
  tab: string;
  /** short lines for the big in-scene headline */
  headline: string[];
  title: string;
  beats: Beat[];
  tech: string[];
  principle: number;
};

export const STEPS: Step[] = [
  {
    id: "join",
    act: "setup",
    tab: "Join",
    headline: ["Six hospitals,", "one model"],
    title: "Hospitals across India join FLARE",
    beats: [
      {
        say: "Six hospitals across India join FLARE — Pune, Mumbai, Bengaluru, Delhi, Kolkata and Chennai.",
        cap: "6 hospitals join the federation",
      },
      {
        say: "Each one is a federated client, with its own patients, its own scanners and its own protocols.",
        cap: "Different patients. Different scanners.",
      },
      {
        say: "Alone, none of them has enough labelled CT data to train a lung cancer model you would trust.",
        cap: "Alone: not enough data to trust",
      },
    ],
    tech: ["Flower (FLWR)", "Docker"],
    principle: 0,
  },
  {
    id: "local",
    act: "setup",
    tab: "Data stays local",
    headline: ["The data", "never leaves"],
    title: "CT scans never leave the hospital",
    beats: [
      {
        say: "Here is the rule everything else is built around. Patient data never leaves the hospital.",
        cap: "RULE #1 — data never leaves",
      },
      {
        say: "Every CT study, every report, every identity stays inside the hospital's own network and PACS.",
        cap: "Scans stay in the local PACS",
      },
      {
        say: "There is no upload path for raw data, and no national patient directory that could ever be breached.",
        cap: "No central patient directory",
      },
    ],
    tech: ["PACS", "DICOM", "pydicom"],
    principle: 3,
  },
  {
    id: "train",
    act: "learn",
    tab: "Local training",
    headline: ["The model", "goes to", "the data"],
    title: "Each hospital trains on its own data",
    beats: [
      { say: "So instead of moving the data, FLARE moves the model.", cap: "The model travels to the data" },
      {
        say: "Each hospital trains its own copy on its own scans, using MONAI and PyTorch.",
        cap: "Every hospital trains locally",
      },
      { say: "The compute travels to the data. Never the other way round.", cap: "Compute goes to the data" },
    ],
    tech: ["MONAI", "PyTorch", "3D CNN"],
    principle: 0,
  },
  {
    id: "upload",
    act: "learn",
    tab: "Share updates",
    headline: ["Only the", "learning", "travels"],
    title: "Only encrypted model updates travel",
    beats: [
      {
        say: "When a round of training finishes, the hospital sends only what it learned.",
        cap: "Only what was learned is sent",
      },
      { say: "Model parameters and gradients. Numbers, not pictures.", cap: "Numbers, not pictures" },
      {
        say: "Encrypted in transit, and with secure aggregation the server sees only the combined sum, never one hospital's update.",
        cap: "TLS + SecAgg+ — only the sum",
      },
    ],
    tech: ["TLS", "SecAgg+", "Differential privacy"],
    principle: 1,
  },
  {
    id: "aggregate",
    act: "learn",
    tab: "FedAvg",
    headline: ["Six updates,", "one global", "model"],
    title: "The server averages the updates (FedAvg)",
    beats: [
      {
        say: "The FLARE server averages every hospital's update using Federated Averaging.",
        cap: "FedAvg combines the updates",
      },
      {
        say: "Larger datasets carry more weight, and the result is a single improved global model.",
        cap: "One improved global model",
      },
      {
        say: "The server stores no scans, no records and no identities. There is nothing there to leak.",
        cap: "The server has nothing to leak",
      },
    ],
    tech: ["FedAvg", "Flower server", "MLflow"],
    principle: 1,
  },
  {
    id: "return",
    act: "learn",
    tab: "Global model",
    headline: ["Everyone gets", "the better", "model"],
    title: "The improved global model goes back",
    beats: [
      {
        say: "That improved model is sent straight back to every participating hospital.",
        cap: "The global model returns",
      },
      {
        say: "A small district hospital now runs a model shaped by data from six cities it will never see.",
        cap: "Small hospitals, big-data accuracy",
      },
    ],
    tech: ["Global model", "Versioned rollout"],
    principle: 1,
  },
  {
    id: "rounds",
    act: "learn",
    tab: "Repeat",
    headline: ["Round after", "round, it", "improves"],
    title: "Round after round, the model gets better",
    beats: [
      { say: "Train, share, aggregate, distribute — and repeat.", cap: "Repeat, round after round" },
      {
        say: "Every round the model sees more of India: more regions, more scanners, more variation.",
        cap: "Learning from all of India",
      },
      {
        say: "Domain adaptation absorbs that variation, so accuracy rises for everyone at the same time.",
        cap: "Accuracy rises for everyone",
      },
    ],
    tech: ["Non-IID data", "Domain adaptation"],
    principle: 1,
  },
  {
    id: "predict",
    act: "clinic",
    tab: "Predict",
    headline: ["A new", "patient", "arrives"],
    title: "A new patient is analysed inside the hospital",
    beats: [
      { say: "Now a new patient walks into the hospital in Pune.", cap: "A new patient arrives" },
      {
        say: "Their CT is pulled from local storage and scored by the on-premise FLARE model.",
        cap: "Scored inside the hospital",
      },
      { say: "Lung cancer risk: zero point eight seven. High.", cap: "Risk 0.87 — HIGH" },
    ],
    tech: ["FastAPI", "SimpleITK", "PostgreSQL"],
    principle: 0,
  },
  {
    id: "explain",
    act: "clinic",
    tab: "Explain",
    headline: ["Show your", "work"],
    title: "Grad-CAM shows why",
    beats: [
      { say: "But a number on its own is not something a doctor can act on.", cap: "A number alone isn't enough" },
      {
        say: "Grad-CAM lights up the exact region that drove the prediction — here, the right upper lobe.",
        cap: "Grad-CAM shows the region",
      },
      { say: "The model has to show its work.", cap: "The model shows its work" },
    ],
    tech: ["Captum", "Grad-CAM"],
    principle: 2,
  },
  {
    id: "decide",
    act: "clinic",
    tab: "Decide",
    headline: ["The doctor", "decides"],
    title: "The radiologist makes the call",
    beats: [
      {
        say: "The radiologist sees the score, the heatmap, and the patient's own history.",
        cap: "Radiologist reviews the evidence",
      },
      { say: "FLARE assists the decision. It never makes it.", cap: "FLARE assists — never decides" },
      {
        say: "Data stayed local. Knowledge travelled. The patient got an earlier answer.",
        cap: "Data local. Knowledge shared.",
      },
    ],
    tech: ["React dashboard", "ABDM / ABHA"],
    principle: 2,
  },
  {
    id: "outbreak",
    act: "beyond",
    tab: "Outbreak",
    headline: ["A new", "outbreak"],
    title: "Now change the disease",
    beats: [
      {
        say: "Now change the disease. An unknown respiratory illness starts appearing across the country.",
        cap: "A new outbreak begins",
      },
      {
        say: "Hospitals in different cities see unfamiliar CT patterns within days of each other.",
        cap: "Unfamiliar patterns, many cities",
      },
      {
        say: "Traditionally nobody can pool that data fast enough. Consent, law and logistics all take months.",
        cap: "Pooling data would take months",
      },
    ],
    tech: ["COVID-like", "Emerging disease"],
    principle: 3,
  },
  {
    id: "pivot",
    act: "beyond",
    tab: "Same system",
    headline: ["Same system,", "new disease"],
    title: "The same federation retrains itself",
    beats: [
      {
        say: "FLARE does not need a new system. The same federation retrains on the new cases.",
        cap: "Same infrastructure, new disease",
      },
      {
        say: "Each hospital learns from its own outbreak patients and shares only model updates.",
        cap: "Learn locally, share the learning",
      },
      {
        say: "Within days the whole network has a detector no single hospital could have built alone.",
        cap: "Days, not months",
      },
    ],
    tech: ["Flower (FL)", "SecAgg+", "Differential privacy"],
    principle: 1,
  },
  {
    id: "timeline",
    act: "beyond",
    tab: "Timeline",
    headline: ["Weeks,", "not months"],
    title: "A pandemic on FLARE's clock",
    beats: [
      {
        say: "Weeks one and two: the first hospitals see unusual cases and start local training.",
        cap: "Weeks 1–2 · first signals",
      },
      {
        say: "Weeks three to six: more hospitals join in, and each aggregation round makes the model sharper.",
        cap: "Weeks 3–6 · the model sharpens",
      },
      {
        say: "Weeks six to twelve, at the peak, the model supports triage and helps allocate scarce resources.",
        cap: "Weeks 6–12 · triage at the peak",
      },
      {
        say: "After the peak the same model keeps learning, and feeds recovery and rehabilitation planning.",
        cap: "Post-peak · it keeps learning",
      },
    ],
    tech: ["Continuous learning", "Triage support"],
    principle: 1,
  },
  {
    id: "beyond",
    act: "beyond",
    tab: "Beyond",
    headline: ["One system,", "many", "diseases"],
    title: "Multiple diseases, one infrastructure",
    beats: [
      { say: "And it is the same infrastructure every time.", cap: "One infrastructure, many diseases" },
      {
        say: "Lung cancer, COVID-like respiratory disease, tuberculosis and pneumonia, other medical imaging tasks, rare disease research, public health.",
        cap: "Built once, reused for each",
      },
      {
        say: "Built for India. Built on privacy. Built for better outcomes.",
        cap: "Built for India. Built on privacy.",
      },
    ],
    tech: ["Shared FL platform", "Public health"],
    principle: 2,
  },
];

export const PRINCIPLES = [
  { t: "Data stays local", d: "No scan, report or identity leaves the hospital." },
  { t: "Knowledge travels", d: "Only encrypted model parameters move." },
  { t: "Explainable, not autonomous", d: "Evidence for a radiologist, not a verdict." },
  { t: "No central directory", d: "Nothing nationwide to breach or misuse." },
];
