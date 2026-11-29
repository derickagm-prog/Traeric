// 5. Knowledge Base — question → answer grounded in stored evidence (experiments, discoveries).
import { useState } from "react";
import { api, errMsg } from "../api";
import type { KbAnswer } from "../api";
import { Badge, Button, Empty, ErrorBox, Panel } from "../components/ui";
import { fmt } from "../lib/format";

const EXAMPLES = [
  "Does speed harmonisation reduce hard braking?",
  "What adoption level is needed for early exit positioning to help?",
  "Which driver profiles are worse off under P4?",
];

export function KnowledgeView() {
  const [q, setQ] = useState("");
  const [busy, setBusy] = useState(false);
  const [ans, setAns] = useState<KbAnswer | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const run = async (query: string) => {
    if (!query.trim()) return;
    setBusy(true);
    setErr(null);
    try {
      setAns(await api.kbSearch(query.trim()));
    } catch (e) {
      setAns(null);
      setErr(errMsg(e));
    } finally {
      setBusy(false);
    }
  };
  return (
    <div className="h-full overflow-auto p-4">
      <div className="mx-auto max-w-4xl space-y-3">
        <div>
          <h1 className="text-lg font-semibold text-slate-100">Knowledge Base</h1>
          <p className="text-xs text-slate-500">Answers are assembled only from stored evidence (experiment records, reports, discoveries). When the evidence is insufficient, the system says so and proposes an experiment.</p>
        </div>
        <form
          className="flex gap-2"
          onSubmit={(e) => {
            e.preventDefault();
            run(q);
          }}
        >
          <input
            className="flex-1 rounded-md border border-ink-600 bg-ink-950 px-3 py-2 text-sm text-slate-100 outline-none focus:border-accent/70"
            placeholder="Ask a research question…"
            value={q}
            onChange={(e) => setQ(e.target.value)}
          />
          <Button variant="primary" busy={busy} disabledReason={!q.trim() ? "type a question" : null} onClick={() => run(q)}>
            Search
          </Button>
        </form>
        <div className="flex flex-wrap gap-1.5">
          {EXAMPLES.map((x) => (
            <button
              key={x}
              type="button"
              className="rounded-full border border-ink-600 px-2.5 py-0.5 text-[11px] text-slate-400 hover:border-accent/60 hover:text-accent"
              onClick={() => {
                setQ(x);
                run(x);
              }}
            >
              {x}
            </button>
          ))}
        </div>
        {err && <ErrorBox>GET /api/kb/search failed: {err}</ErrorBox>}
        {ans && (
          <>
            <Panel title="Answer" right={<Badge tone={ans.sufficient ? "green" : "amber"}>{ans.sufficient ? "evidence sufficient" : "insufficient evidence"}</Badge>}>
              {!ans.sufficient && (
                <div className="mb-2 rounded border border-amber-500/40 bg-amber-500/5 px-3 py-2 text-xs text-amber-200">
                  The stored evidence is not sufficient to answer this reliably. Treat the text below as a pointer, not a conclusion.
                </div>
              )}
              <p className="whitespace-pre-wrap text-sm text-slate-200">{ans.answer || "—"}</p>
              {ans.proposed_experiment !== undefined && ans.proposed_experiment !== null && (
                <div className="mt-3">
                  <div className="mb-1 text-[10px] uppercase tracking-wider text-slate-500">Proposed experiment</div>
                  <pre className="whitespace-pre-wrap rounded border border-ink-700 bg-ink-950 p-2 font-mono text-[11px] text-slate-300">
                    {typeof ans.proposed_experiment === "string" ? ans.proposed_experiment : JSON.stringify(ans.proposed_experiment, null, 1)}
                  </pre>
                </div>
              )}
            </Panel>
            <Panel title={`Evidence (${ans.evidence.length})`}>
              {ans.evidence.length === 0 ? (
                <Empty title="No matching evidence" />
              ) : (
                <ul className="space-y-2">
                  {ans.evidence.map((e) => (
                    <li key={`${e.type}-${e.id}`} className="border-t border-ink-800 pt-2 first:border-t-0 first:pt-0">
                      <div className="flex items-center gap-2">
                        <Badge tone="cyan">{e.type}</Badge>
                        <span className="text-xs font-medium text-slate-200">{e.title}</span>
                        <span className="ml-auto font-mono text-[10px] text-slate-500">
                          id {e.id}
                          {e.score !== undefined && e.score !== null ? ` · score ${fmt(e.score, 2)}` : ""}
                        </span>
                      </div>
                      <p className="mt-0.5 text-[11px] text-slate-400">{e.snippet}</p>
                    </li>
                  ))}
                </ul>
              )}
            </Panel>
          </>
        )}
      </div>
    </div>
  );
}
