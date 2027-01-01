"""Scripted research presentation. Never changes model weights or measured scores."""
from copy import deepcopy
import time

PAPER = {
    "title": "Federated deep learning for detecting COVID-19 lung abnormalities in CT: a privacy-preserving multinational validation study",
    "url": "https://www.nature.com/articles/s41746-021-00431-6",
    "pdf": "https://www.nature.com/articles/s41746-021-00431-6.pdf",
    "method": "Federated chest CT learning · COVID-19 lung abnormalities",
}
STAGES = [
    "Respiratory research review preview · COVID-19 chest CT",
    "Preparing cross-hospital lung-imaging preview",
    "Federated chest CT model update preview",
    "Hospital adaptation preview · Pune, Mumbai, Delhi, Chennai",
    "Research preview ready · press Test research update",
]


ENTITIES = ("global", "pune", "mumbai", "delhi", "chennai")
SAMPLES = tuple(f"nodule-{kind}-{i}.npy" for kind in ("benign", "malignant") for i in range(1, 4))


class ResearchDemo:
    def __init__(self):
        self.reset()

    def reset(self, keep_baseline=False):
        baseline = getattr(self, "evaluations", {}).get("baseline") if keep_baseline else None
        self.evaluations = {"baseline": baseline} if baseline else {}
        self.progress = {"phase": "idle", "step": -1, "file": None, "events": [], "result": None, "test_started_at": None, "test_finished_at": None, "test_completed": 0, "test_total": len(ENTITIES) * len(SAMPLES), "test_entity": None, "test_sample": None}

    def record(self, phase, metrics):
        self.evaluations[phase] = deepcopy(metrics)

    def snapshot(self):
        return {**deepcopy(self.progress), "unlocked": all(p in self.evaluations for p in ("baseline", "trained")), "paper": PAPER, "stages": STAGES, "simulated": True}

    def start(self, filename):
        if not all(p in self.evaluations for p in ("baseline", "trained")):
            raise ValueError("Complete baseline testing, training, and post-training testing first.")
        self.progress = {**self.progress, "phase": "processing", "step": -1, "file": filename, "events": [], "result": None, "test_started_at": None, "test_finished_at": None, "test_completed": 0, "test_entity": None, "test_sample": None}

    def run(self, delay=1.4):
        try:
            for i, message in enumerate(STAGES):
                self.progress = {**self.progress, "step": i, "events": [*self.progress["events"], {"t": int(time.time() * 1000), "who": "research", "msg": message}]}
                time.sleep(delay)
            self.progress = {**self.progress, "phase": "ready"}
        except Exception:
            self.progress = {**self.progress, "phase": "error"}

    def start_test(self):
        if self.progress["phase"] not in ("ready", "tested"):
            raise ValueError("Wait for the research preview to finish.")
        self.progress = {**self.progress, "phase": "testing", "result": None, "test_started_at": int(time.time() * 1000), "test_finished_at": None, "test_completed": 0, "test_entity": None, "test_sample": None}
        self.log("research", "Research test preview started · 6 scans × 5 models · projected scores")

    def log(self, who, message):
        self.progress = {**self.progress, "events": [*self.progress["events"], {"t": int(time.time() * 1000), "who": who, "msg": message}]}

    def run_test(self, delay=0.25):
        if self.progress["phase"] != "testing":
            raise ValueError("Start the research test first.")
        try:
            for sample in SAMPLES:
                for entity in ENTITIES:
                    self.progress = {**self.progress, "test_entity": entity, "test_sample": sample}
                    self.log(entity, f"Research preview · reviewing {sample}")
                    time.sleep(delay)
                    self.progress = {**self.progress, "test_completed": self.progress["test_completed"] + 1}
            # These projections never replace measured clinical model scores.
            trained = self.evaluations["trained"]
            projected = {e: {k: v + (1.0 - v) * 0.2 for k, v in metrics.items()} for e, metrics in trained.items()}
            finished = int(time.time() * 1000)
            result = {"baseline": deepcopy(self.evaluations["baseline"]), "trained": deepcopy(trained), "research": projected, "simulated": True}
            self.log("research", f"Research test preview complete · 30 comparisons · {(finished - self.progress['test_started_at']) / 1000:.1f} s presentation elapsed")
            self.progress = {**self.progress, "phase": "tested", "result": result, "test_finished_at": finished, "test_entity": None, "test_sample": None}
        except Exception:
            self.progress = {**self.progress, "phase": "error", "test_finished_at": int(time.time() * 1000), "test_entity": None}
            self.log("research", "Research test preview failed · retry by uploading the paper")
        return self.snapshot()
