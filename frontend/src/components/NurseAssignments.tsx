import { useCallback, useEffect, useState, type FormEvent } from "react";
import { request } from "../services/api";
import Modal from "./Modal";
import "./healthcare.css";

type Nurse = { id: string; name: string };
type Resident = { id: string; firstName: string; lastName: string; room: { number: string } | null };
type Duty = {
  id: string; title: string; details: string | null; shift: string | null;
  dueAt: string | null; status: string; resident: Resident | null; assignedTo: Nurse | null;
};
type Schedule = { nurses: Nurse[]; residents: Resident[]; duties: Duty[] };
const shifts = ["Day", "Evening", "Night"];
const localDateTime = (value: string | null) => {
  if (!value) return "";
  const date = new Date(value);
  return new Date(date.getTime() - date.getTimezoneOffset() * 60000).toISOString().slice(0, 16);
};

export default function NurseAssignments() {
  const [schedule, setSchedule] = useState<Schedule | null>(null);
  const [filter, setFilter] = useState("All shifts");
  const [editor, setEditor] = useState<Duty | "new" | null>(null);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const load = useCallback(async () => {
    setLoading(true); setError("");
    try { setSchedule(await request<Schedule>("/nursing/assignments")); }
    catch (e) { setError(e instanceof Error ? e.message : "Could not load duties."); }
    finally { setLoading(false); }
  }, []);
  useEffect(() => { void load(); }, [load]);
  useEffect(() => {
    if (editor) return;
    const timer = window.setInterval(() => { void load(); }, 30000);
    return () => window.clearInterval(timer);
  }, [editor, load]);

  async function save(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!editor) return;
    const form = new FormData(event.currentTarget);
    const value = (key: string) => String(form.get(key) || "").trim();
    setBusy(true); setError(""); setNotice("");
    try {
      const body = { nurseId: value("nurseId"), residentId: value("residentId"), title: value("title"),
        details: value("details"), shift: value("shift"), dueAt: new Date(value("dueAt")).toISOString() };
      await request("/nursing/assignments" + (editor === "new" ? "" : "/" + editor.id), {
        method: editor === "new" ? "POST" : "PATCH", body: JSON.stringify(body),
      });
      setEditor(null); setNotice("Duty saved."); await load();
    } catch (e) { setError(e instanceof Error ? e.message : "Could not save the duty."); }
    finally { setBusy(false); }
  }
  const current = editor && editor !== "new" ? editor : null;
  const duties = schedule?.duties.filter(d => filter === "All shifts" || d.shift === filter) ?? [];
  const open = schedule?.duties.filter(d => d.status !== "COMPLETED") ?? [];
  const overdue = open.filter(d => d.dueAt && new Date(d.dueAt).getTime() < Date.now()).length;
  return <section className="panel health-panel health-workspace">
    <div className="health-heading"><div><h2>Nurse duty assignments</h2><p>Schedule resident care for the nursing team.</p></div>
      <div className="health-actions"><button className="secondary-button" onClick={() => void load()}>Refresh</button>
        <button className="primary-button" disabled={!schedule?.nurses.length || !schedule?.residents.length} onClick={() => { setError(""); setEditor("new"); }}>Assign duty</button></div>
    </div>
    {error && <div className="inline-error" role="alert">{error}</div>}
    {notice && <p className="health-notice" role="status">{notice}</p>}
    {schedule && <div className="role-metric-grid">
      {[["Nurses", schedule.nurses.length], ["Open duties", open.length], ["In progress", open.filter(d => d.status === "IN_PROGRESS").length], ["Overdue", overdue]].map(([label, count]) =>
        <div className="role-metric-card" key={label}><span className="role-metric-label">{label}</span><strong>{count}</strong></div>)}
    </div>}
    <label className="health-toolbar">Shift <select value={filter} onChange={e => setFilter(e.target.value)}>
      {["All shifts", ...shifts].map(s => <option key={s}>{s}</option>)}
    </select></label>
    {loading && <p>Loading assignments…</p>}
    {!loading && !duties.length && <p className="health-empty">No duties for this shift.</p>}
    {schedule && <p className="health-empty">Showing the latest 300 assignments. Updates refresh every 30 seconds.</p>}
    {duties.map(d => <article className="health-entry" key={d.id}>
      <strong>{d.title}</strong>
      <small>{d.assignedTo?.name || "Unassigned"} · {d.shift || "Shift unspecified"} · {d.status.replaceAll("_", " ")}</small>
      <p>{d.resident ? d.resident.firstName + " " + d.resident.lastName + (d.resident.room ? " · Room " + d.resident.room.number : "") : "No resident"}</p>
      <p>{d.dueAt ? new Date(d.dueAt).toLocaleString() : "No due time"}</p>
      {d.details && <p>{d.details}</p>}
      {d.status === "UPCOMING" && <button className="secondary-button" onClick={() => { setError(""); setEditor(d); }}>Edit assignment</button>}
    </article>)}
    {editor && schedule && <Modal title={editor === "new" ? "Assign a nurse duty" : "Edit duty assignment"} onClose={() => { if (!busy) { setEditor(null); setError(""); } }}>
      <form className="health-form" onSubmit={save}>
        <label>Nurse<select name="nurseId" required defaultValue={current?.assignedTo?.id || ""}>
          <option value="" disabled>Select a nurse</option>
          {schedule.nurses.map(n => <option value={n.id} key={n.id}>{n.name}</option>)}
        </select></label>
        <label>Resident<select name="residentId" required defaultValue={current?.resident?.id || ""}>
          <option value="" disabled>Select a resident</option>
          {schedule.residents.map(r => <option value={r.id} key={r.id}>{r.firstName} {r.lastName}{r.room ? " · Room " + r.room.number : ""}</option>)}
        </select></label>
        <label>Duty title<input name="title" required maxLength={120} defaultValue={current?.title || ""} /></label>
        <label>Shift<select name="shift" defaultValue={current?.shift || "Day"}>
          {shifts.map(s => <option key={s}>{s}</option>)}
          {current?.shift && !shifts.includes(current.shift) && <option value={current.shift}>{current.shift}</option>}
        </select></label>
        <label>Due date and time<input name="dueAt" type="datetime-local" required defaultValue={localDateTime(current?.dueAt || null)} /></label>
        <label>Instructions<textarea name="details" maxLength={2000} defaultValue={current?.details || ""} /></label>
        {error && <div className="inline-error" role="alert">{error}</div>}
        <div className="health-actions"><button type="button" className="secondary-button" onClick={() => setEditor(null)}>Cancel</button>
          <button className="primary-button" disabled={busy}>{busy ? "Saving…" : "Save assignment"}</button></div>
      </form>
    </Modal>}
  </section>;
}
