"""FLOW Knowledge Base — SQLite store of experiments, reports, discoveries, hypotheses, and a
natural-language question answerer that ONLY cites stored evidence.

No external LLM is required: retrieval is local BM25 over evidence documents plus a small
rule-based parser (English/Spanish) for adoption %, policy names, demand changes and places.
Answers always list the experiment/report ids they rely on. When the evidence does not cover
the question, the answer says so and proposes a concrete experiment configuration.
"""
from __future__ import annotations

import json
import math
import re
import sqlite3
import time
from collections import Counter
from pathlib import Path

from flow.paths import DISCOVERIES, KB_DIR, REPORTS

SCHEMA = """
CREATE TABLE IF NOT EXISTS runs (run_id TEXT PRIMARY KEY, grp TEXT, policy TEXT, adoption REAL, acceptance REAL,
  seed INT, network TEXT, rate REAL, summary TEXT, indexed REAL);
CREATE TABLE IF NOT EXISTS reports (grp TEXT PRIMARY KEY, payload TEXT, report TEXT, indexed REAL);
CREATE TABLE IF NOT EXISTS discoveries (id TEXT PRIMARY KEY, grp TEXT, status TEXT, record TEXT, indexed REAL);
CREATE TABLE IF NOT EXISTS hypotheses (id INTEGER PRIMARY KEY AUTOINCREMENT, text TEXT, source TEXT, status TEXT,
  created REAL);
CREATE TABLE IF NOT EXISTS models (name TEXT PRIMARY KEY, kind TEXT, path TEXT, meta TEXT, created REAL);
CREATE TABLE IF NOT EXISTS networks (name TEXT PRIMARY KEY, meta TEXT, indexed REAL);
"""

POLICY_WORDS = {
    "P1": ["harmon", "armoniz", "speed advice", "velocidad recomendada", "shockwave", "onda"],
    "P2": ["exit", "salida", "lane position", "carril", "prepar"],
    "P3": ["merge", "incorpor", "on-ramp", "entrada", "ramp"],
    "P4": ["combin", "all strateg", "todas"],
    "P5": ["learn", "aprend", "ai policy", "ia", "optuna", "rl"],
}
METRIC_WORDS = {
    "mean_system_time_s": ["time", "tiempo", "delay", "retraso", "travel"],
    "trips.arrived": ["throughput", "completed", "completad", "viajes"],
    "hard_brakes": ["brak", "fren"],
    "lane_changes": ["lane change", "cambio de carril", "cambios de carril", "cambios frecuentes"],
    "mean_insertion_wait_s": ["queue", "cola", "wait", "espera", "entrada", "entry"],
    "co2_kg": ["co2", "emission", "emisi", "energ", "fuel", "combustible"],
}


def _tok(s: str) -> list[str]:
    return [t for t in re.findall(r"[a-záéíóúñ0-9%]+", s.lower()) if len(t) > 1]


class KnowledgeBase:
    def __init__(self, path: Path | None = None):
        KB_DIR.mkdir(parents=True, exist_ok=True)
        self.path = path or KB_DIR / "flow_kb.sqlite"
        self.db = sqlite3.connect(self.path)
        self.db.executescript(SCHEMA)

    # ------------------------------------------------------------------ indexing
    def index_group(self, group: str, payload: dict | None, report: dict) -> None:
        from flow.experiments.runner import load_group
        now = time.time()
        for s in load_group(group):
            if "error" in s:
                continue
            self.db.execute("REPLACE INTO runs VALUES (?,?,?,?,?,?,?,?,?,?)",
                            (s["run_id"], group, s["policy"], s["adoption"], s["acceptance"], s["seed"],
                             s["network"], (payload or {}).get("base", {}).get("demand", {}).get("rate_veh_s"),
                             json.dumps(s, default=float), now))
        self.db.execute("REPLACE INTO reports VALUES (?,?,?,?)",
                        (group, json.dumps(payload or {}), json.dumps(report, default=float), now))
        self.db.commit()

    def index_all(self) -> int:
        n = 0
        for p in sorted(REPORTS.glob("*.json")):
            rep = json.loads(p.read_text())
            self.index_group(rep["group"], rep.get("payload"), rep)
            n += 1
        for p in sorted(DISCOVERIES.glob("*.json")):
            d = json.loads(p.read_text())
            self.add_discovery(d)
        return n

    def add_discovery(self, d: dict) -> None:
        self.db.execute("REPLACE INTO discoveries VALUES (?,?,?,?,?)",
                        (d["id"], d.get("group"), d.get("status"), json.dumps(d, default=float), time.time()))
        self.db.commit()

    def add_hypothesis(self, text: str, source: str) -> None:
        self.db.execute("INSERT INTO hypotheses (text, source, status, created) VALUES (?,?,?,?)",
                        (text, source, "open", time.time()))
        self.db.commit()

    def add_model(self, name: str, kind: str, path: str, meta: dict) -> None:
        self.db.execute("REPLACE INTO models VALUES (?,?,?,?,?)", (name, kind, path, json.dumps(meta, default=float),
                                                                   time.time()))
        self.db.commit()

    # ------------------------------------------------------------------ evidence documents
    def _documents(self) -> list[dict]:
        docs = []
        for grp, payload, rep in self.db.execute("SELECT grp, payload, report FROM reports"):
            rep, payload = json.loads(rep), json.loads(payload)
            base = payload.get("base", {})
            rate = base.get("demand", {}).get("rate_veh_s", 2.0)
            net = base.get("network", "heft_l1")
            noise = next((c["effects"]["mean_system_time_s"] for c in rep.get("comparisons", [])
                          if c["policy"] == "P0-placebo"), None)
            for c in rep.get("comparisons", []):
                if c["policy"] == "P0-placebo":
                    continue
                if c.get("effects_robust"):
                    c = {**c, "effects": c["effects_robust"], "basis": "vs mean(P0, placebo)"}
                c = {**c, "noise": noise}
                e = c["effects"]
                txt = (f"{c['policy']} adoption {c['adoption'] * 100:.0f}% acceptance {c['acceptance'] * 100:.0f}% "
                       f"network {net} demand {rate} veh/s group {grp} "
                       + " ".join(f"{k} {v['label']} {v['mean_rel_change'] * 100:+.1f}%" for k, v in e.items()))
                docs.append({"type": "comparison", "id": f"{grp}:{c['policy']}@{c['adoption']}", "group": grp,
                             "policy": c["policy"], "adoption": c["adoption"], "acceptance": c["acceptance"],
                             "rate": rate, "network": net, "data": c, "text": txt})
        for did, rec in self.db.execute("SELECT id, record FROM discoveries"):
            r = json.loads(rec)
            docs.append({"type": "discovery", "id": did, "group": r.get("group"), "policy": r.get("policy"),
                         "adoption": r.get("min_adoption"), "data": r,
                         "text": " ".join(str(r.get(k, "")) for k in ("title", "hypothesis", "problem", "strategy",
                                                                     "why", "human_translation"))})
        for net, meta in self.db.execute("SELECT name, meta FROM networks"):
            docs.append({"type": "network", "id": net, "data": json.loads(meta), "text": meta})
        return docs

    @staticmethod
    def _bm25(query: list[str], docs: list[dict], k1=1.5, b=0.75) -> list[float]:
        toks = [_tok(d["text"]) for d in docs]
        N = len(docs) or 1
        avg = sum(map(len, toks)) / N if toks else 1
        df = Counter(t for ts in toks for t in set(ts))
        out = []
        for ts in toks:
            tf = Counter(ts)
            s = 0.0
            for q in query:
                if q in tf:
                    idf = math.log(1 + (N - df[q] + 0.5) / (df[q] + 0.5))
                    s += idf * tf[q] * (k1 + 1) / (tf[q] + k1 * (1 - b + b * len(ts) / avg))
            out.append(s)
        return out

    # ------------------------------------------------------------------ question answering
    def answer(self, question: str, k: int = 8) -> dict:
        if not self.db.execute("SELECT count(*) FROM reports").fetchone()[0]:
            self.index_all()
        q = question.lower()
        docs = self._documents()
        m = re.search(r"(\d+(?:\.\d+)?)\s*%", q)
        pct = float(m.group(1)) / 100 if m else None
        demand_change = pct if pct is not None and re.search(r"demand|demanda|tráfico|traffic|aument|increas", q) else None
        adoption = None if demand_change is not None else pct
        policies = [p for p, ws in POLICY_WORDS.items() if any(w in q for w in ws)]
        metric = next((mk for mk, ws in METRIC_WORDS.items() if any(w in q for w in ws)), "mean_system_time_s")
        comps = [d for d in docs if d["type"] == "comparison"]
        evidence, sufficient, proposed = [], False, None
        notes = []

        if demand_change is not None:
            rates = sorted({d["rate"] for d in comps})
            notes.append(f"Tested aggregate demand levels: {rates} veh/s.")
            if len(rates) >= 2:
                lo, hi = rates[0], rates[-1]
                notes.append(f"Closest available contrast: {lo} → {hi} veh/s (+{(hi / lo - 1) * 100:.0f}%).")
                sufficient = True
                for d in comps:
                    if d["rate"] in (lo, hi):
                        evidence.append(d)
            if not sufficient or not any(abs(r / rates[0] - 1 - demand_change) < 0.05 for r in rates):
                proposed = {"base": {"demand": {"rate_veh_s": round((rates[0] if rates else 2.0) * (1 + demand_change), 2)}},
                            "policies": policies or ["P4"], "adoptions": [0.1, 0.25, 0.5], "split": "validation",
                            "n_seeds": 5}
        else:
            cand = comps
            if policies:
                cand = [d for d in cand if d["policy"] in policies] or cand
            if adoption is not None:
                tested = sorted({d["adoption"] for d in comps})
                exact = [d for d in cand if abs(d["adoption"] - adoption) < 1e-6]
                if exact:
                    cand, sufficient = exact, True
                else:
                    notes.append(f"Adoption {adoption:.0%} was not tested; tested levels: "
                                 f"{', '.join(f'{t:.0%}' for t in tested)}.")
                    proposed = {"policies": policies or ["P1", "P2", "P3", "P4"], "adoptions": [adoption],
                                "split": "validation", "n_seeds": 5}
                    if tested:
                        near = min(tested, key=lambda t: abs(t - adoption))
                        cand = [d for d in cand if d["adoption"] == near]
                        notes.append(f"Showing the nearest tested level ({near:.0%}) for reference only.")
            else:
                sufficient = bool(cand)
            scores = self._bm25(_tok(question), cand) if cand else []
            ranked = sorted(zip(scores, cand), key=lambda x: (-_effect_rank(x[1], metric), -x[0]))
            evidence = [d for _, d in ranked[:k]]
        places = _places(q)
        if places:
            notes.append(_coverage_note(places))
            nets_needed = {n for p in places for n, ps in PLACES_IN_MODEL.items() if p in ps and n != "heft_l1"} \
                if not all(p in PLACES_IN_MODEL["heft_l1"] for p in places) else {"heft_l1"}
            ev_nets = {d.get("network") for d in evidence if d["type"] == "comparison"}
            if not (nets_needed & ev_nets):
                notes.append("No benchmark has been run on the network that covers these places "
                             f"({', '.join(sorted(nets_needed)) or 'not modelled'}); the results below are from "
                             "other segments and do NOT answer the question.")
                sufficient = False
                proposed = {"base": {"network": sorted(nets_needed)[0] if nets_needed else "heft_l2"},
                            "policies": policies or ["P1", "P2", "P3", "P4"], "adoptions": [0.1, 0.25],
                            "split": "validation", "n_seeds": 5, "placebo": True}
        for d in docs:
            if d["type"] == "discovery" and (not policies or d.get("policy") in policies):
                evidence.append(d)
        text = _compose(question, evidence, metric, notes, sufficient)
        if not evidence:
            sufficient = False
            proposed = proposed or {"policies": policies or ["P4"], "adoptions": [adoption or 0.25],
                                    "split": "validation", "n_seeds": 5}
        return {"question": question, "answer": text, "sufficient": sufficient, "metric": metric,
                "evidence": [_ev(d, metric) for d in evidence[:k]], "proposed_experiment": proposed,
                "method": "local BM25 retrieval + rule-based synthesis over stored results (no LLM)"}


def _effect_rank(d: dict, metric: str) -> float:
    e = d["data"]["effects"].get(metric)
    if not e:
        return 0
    sign = 1 if metric == "trips.arrived" else -1
    return sign * e["mean_rel_change"] + (0.5 if e["ci_excludes_zero"] else 0)


def _ev(d: dict, metric: str) -> dict:
    if d["type"] == "comparison":
        e = d["data"]["effects"][metric]
        lo, hi = e["ci95_rel"]
        return {"type": "comparison", "id": d["id"], "title": f"{d['policy']} @ {d['adoption']:.0%} adoption "
                f"({d['network']}, {d['rate']} veh/s)",
                "snippet": f"{e['label']}: {e['mean_rel_change'] * 100:+.2f}% (95% CI {lo * 100:+.2f} … {hi * 100:+.2f}), "
                           f"n={e['n']} seeds{', significant' if e['ci_excludes_zero'] else ', not significant'}",
                "group": d["group"]}
    return {"type": d["type"], "id": d["id"], "title": d["data"].get("title", d["id"]),
            "snippet": d["data"].get("summary", "")[:300], "group": d.get("group")}


def _compose(question, evidence, metric, notes, sufficient) -> str:
    comps = [d for d in evidence if d["type"] == "comparison"]
    if not comps:
        return ("There is not enough stored evidence to answer this. " + " ".join(notes) +
                " A new experiment is proposed below.").strip()
    lines = []
    best = comps[0]
    e = best["data"]["effects"][metric]
    lo, hi = e["ci95_rel"]
    verdict = "a statistically distinguishable" if e["ci_excludes_zero"] else "no statistically distinguishable"
    nz = best["data"].get("noise")
    if nz:
        lines.append(f"Noise floor in this benchmark (placebo: same traffic, different random seed): "
                     f"{nz['mean_rel_change'] * 100:+.2f}% [{nz['ci95_rel'][0] * 100:+.2f}, {nz['ci95_rel'][1] * 100:+.2f}]. "
                     f"Effects are reported {best['data'].get('basis', 'vs P0')}.")
    lines.append(f"Best stored result for '{e['label']}': {best['policy']} at {best['adoption']:.0%} adoption "
                 f"({best['network']}, {best['rate']} veh/s): {e['mean_rel_change'] * 100:+.2f}% "
                 f"[95% CI {lo * 100:+.2f}, {hi * 100:+.2f}] over {e['n']} paired scenarios — {verdict} effect "
                 f"(evidence: {best['id']}).")
    for d in comps[1:4]:
        e2 = d["data"]["effects"][metric]
        lines.append(f"• {d['policy']} @ {d['adoption']:.0%}: {e2['mean_rel_change'] * 100:+.2f}% "
                     f"({'significant' if e2['ci_excludes_zero'] else 'n.s.'}; {d['id']}).")
    lines += notes
    if not sufficient:
        lines.append("Evidence is only partial for this question; see the proposed experiment.")
    lines.append("All results are simulation outputs on synthetic demand over real OSM geometry.")
    return "\n".join(lines)


PLACES_IN_MODEL = {"heft_l1": ["kendall", "sw 152", "sw 88", "sw 40", "don shula", "874"],
                   "heft_l2": ["homestead", "florida city", "cutler", "kendall", "doral", "miramar", "miami gardens",
                               "hialeah", "medley", "westchester", "836", "dolphin", "874", "i-75", "i 75",
                               "okeechobee"]}


def _places(q: str) -> list[str]:
    allp = {p for ps in PLACES_IN_MODEL.values() for p in ps} | {"pembroke pines", "palmetto", "826", "i-95", "878"}
    return [p for p in allp if p in q]


def _coverage_note(places: list[str]) -> str:
    out = []
    for p in places:
        nets = [n for n, ps in PLACES_IN_MODEL.items() if p in ps]
        out.append(f"'{p}': {'covered by ' + ', '.join(nets) if nets else 'NOT in the modelled network yet'}")
    return "Geographic coverage — " + "; ".join(out) + "."
