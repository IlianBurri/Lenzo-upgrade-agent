import { useState } from "react";
import { STATUS_TEXT, useData, type Run } from "../api";
import { Empty, Icon } from "../ui";
import { RunTable } from "./RunTable";
import { NewRunDialog } from "./NewRun";

export function Runs() {
  const { runs, repos } = useData();
  const [status, setStatus] = useState<"" | Run["status"]>("");
  const [repoId, setRepoId] = useState("");
  const [newRun, setNewRun] = useState(false);

  const shown = runs.filter((r) => (!status || r.status === status) && (!repoId || r.repoId === repoId));

  return (
    <>
      <div className="page-head">
        <h1>Läufe</h1>
        <span className="sub">{runs.length} insgesamt</span>
        <div className="actions">
          <select value={repoId} onChange={(e) => setRepoId(e.target.value)} style={{ width: "auto" }} aria-label="Repo filtern">
            <option value="">Alle Repos</option>
            {repos.map((r) => <option key={r.id} value={r.id}>{r.name}</option>)}
          </select>
          <select value={status} onChange={(e) => setStatus(e.target.value as Run["status"] | "")} style={{ width: "auto" }} aria-label="Status filtern">
            <option value="">Alle Status</option>
            {Object.entries(STATUS_TEXT).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
          </select>
          <button className="btn primary" onClick={() => setNewRun(true)}><Icon name="play" /> Neuer Lauf</button>
        </div>
      </div>
      <div className="card">
        {shown.length === 0
          ? <Empty title={runs.length ? "Kein Lauf passt zum Filter" : "Noch keine Läufe"} />
          : <RunTable runs={shown} />}
      </div>
      {newRun && <NewRunDialog onClose={() => setNewRun(false)} />}
    </>
  );
}
