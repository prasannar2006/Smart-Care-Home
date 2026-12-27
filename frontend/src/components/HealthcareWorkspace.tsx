import { useCallback, useEffect, useRef, useState, type FormEvent } from "react";
import { request } from "../services/api";
import Modal from "./Modal";
import "./healthcare.css";

type Person = { id: string; name: string };
type Resident = { id: string; firstName: string; lastName: string; room?: { number: string; wing: string } | null };
type RecordEntry = { id: string; type: string; findings: string; assessment?: string; plan?: string; recordedAt: string; author: Person };
type Vital = { id: string; systolic?: number; diastolic?: number; pulse?: number; temperature?: number; oxygen?: number; note?: string; createdAt: string; author: Person };
type Administration = { id: string; scheduledAt: string; outcome: string; note?: string; author: Person };
type Medication = { id: string; name: string; dose: string; frequency: string; instructions?: string; startAt: string; endAt?: string; scheduledTimes: string[]; status: string; doctor: Person; administrations: Administration[] };
type Plan = { id: string; title: string; goals: string; actions: string; reviewAt?: string; status: string; doctor: Person; notes: { id: string; note: string; createdAt: string; author: Person }[] };
type Incident = { id: string; category: string; description: string; occurredAt: string; status: string; reviewNote?: string; reporter: Person; reviewer?: Person };
type Trend = { metric: string; latestObservationId: string; direction: "rising" | "falling"; values: number[]; review?: string | null };
type History = { trends: Trend[]; incidents: Incident[]; records: RecordEntry[]; observations: Vital[]; medications: Medication[]; plans: Plan[] };
type Tab = "Medical records" | "Vital signs" | "Medication" | "Care plans" | "Incidents" | "Trends";
type Editor = { kind: "record" | "vital" | "medication" | "plan" | "editPlan" | "note" | "outcome" | "incident" | "reviewIncident" | "reviewTrend"; id?: string; plan?: Plan; medication?: Medication; trendId?: string };
const tabs: Tab[] = ["Medical records", "Vital signs", "Medication", "Care plans", "Incidents", "Trends"];
const format = (date?: string) => date ? new Date(date).toLocaleString() : "Not set";
const localInput = (date?: string) => {
  const value = date ? new Date(date) : new Date();
  return new Date(value.getTime() - value.getTimezoneOffset() * 60000).toISOString().slice(0, 16);
};
const titleCase = (value: string) => value.toLowerCase().replaceAll("_", " ").replace(/^./, c => c.toUpperCase());
const failure = (error: unknown) => error instanceof Error ? error.message : "Could not load healthcare information.";

export default function HealthcareWorkspace({ role, initialTab = "Medical records" }: { role: "DOCTOR" | "NURSE"; initialTab?: Tab }) {
  const [residents, setResidents] = useState<Resident[]>([]);
  const [selected, setSelected] = useState("");
  const [tab, setTab] = useState<Tab>(initialTab);
  const [history, setHistory] = useState<History | null>(null);
  const [editor, setEditor] = useState<Editor | null>(null);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [busy, setBusy] = useState(false);
  const [loading, setLoading] = useState(true);
  const historyRequest = useRef(0);

  const loadResidents = useCallback(async () => {
    try {
      const result = await request<{ residents: Resident[] }>("/healthcare/residents");
      setResidents(result.residents);
      setSelected(old => result.residents.some(r => r.id === old) ? old : result.residents[0]?.id || "");
    } catch (e) { setError(failure(e)); }
    finally { setLoading(false); }
  }, []);
  const loadHistory = useCallback(async () => {
    if (!selected) return;
    const current = ++historyRequest.current;
    setLoading(true); setHistory(null);
    try {
      const result = await request<History>("/healthcare/residents/" + encodeURIComponent(selected));
      if (current === historyRequest.current) setHistory(result);
    } catch (e) { if (current === historyRequest.current) setError(failure(e)); }
    finally { if (current === historyRequest.current) setLoading(false); }
  }, [selected]);
  useEffect(() => { void loadResidents(); }, [loadResidents]);
  useEffect(() => { void loadHistory(); }, [loadHistory]);

  async function save(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!editor || !selected) return;
    const form = new FormData(event.currentTarget);
    const str = (key: string) => String(form.get(key) || "").trim();
    const optional = (key: string) => str(key) || undefined;
    const iso = (key: string) => str(key) ? new Date(str(key)).toISOString() : undefined;
    let path = "", method = "POST", body: Record<string, unknown> = {};
    try {
      if (editor.kind === "record") {
        path = "/records"; body = { residentId: selected, type: str("type"), findings: str("findings"), assessment: optional("assessment"), plan: optional("plan") };
      } else if (editor.kind === "vital") {
        path = "/vitals"; body = { residentId: selected, note: optional("note") };
        for (const key of ["systolic", "diastolic", "pulse", "temperature", "oxygen"]) if (str(key)) body[key] = Number(str(key));
      } else if (editor.kind === "medication") {
        path = "/medications"; body = { residentId: selected, name: str("name"), dose: str("dose"), frequency: str("frequency"),
          instructions: optional("instructions"), startAt: iso("startAt"), endAt: iso("endAt"),
          scheduledTimes: Array.from(form.getAll("scheduledTimes"), value => new Date(String(value)).toISOString()) };
      } else if (editor.kind === "plan" || editor.kind === "editPlan") {
        path = editor.kind === "plan" ? "/plans" : "/plans/" + editor.id; method = editor.kind === "plan" ? "POST" : "PATCH";
        body = { ...(editor.kind === "plan" ? { residentId: selected } : { status: str("status") }),
          title: str("title"), goals: str("goals"), actions: str("actions"), reviewAt: iso("reviewAt") ?? (editor.kind === "editPlan" ? null : undefined) };
      } else if (editor.kind === "note") {
        path = "/plans/" + editor.id + "/notes"; body = { note: str("note") };
      } else if (editor.kind === "incident") {
        path = "/incidents"; body = { residentId: selected, category: str("category"), description: str("description"), occurredAt: iso("occurredAt") };
      } else if (editor.kind === "reviewTrend") {
        path = "/residents/" + encodeURIComponent(selected) + "/trends/" + editor.id + "/review";
        body = { latestObservationId: str("latestObservationId"), note: str("note") };
      } else if (editor.kind === "reviewIncident") {
        path = "/incidents/" + editor.id + "/review"; method = "PATCH"; body = { reviewNote: str("reviewNote") };
      } else if (editor.kind === "outcome") {
        path = "/medications/" + editor.id + "/administrations"; body = { scheduledAt: str("scheduledAt"), outcome: str("outcome"), note: optional("note") };
      }
      setBusy(true); setError(""); setNotice("");
      await request("/healthcare" + path, { method, body: JSON.stringify(body) });
      setEditor(null); setNotice("Healthcare entry saved."); await loadHistory();
    } catch (e) { setError(failure(e)); }
    finally { setBusy(false); }
  }
  async function endOrder(id: string) {
    if (!window.confirm("End this medication order?")) return;
    setBusy(true); setError(""); setNotice("");
    try { await request("/healthcare/medications/" + id + "/end", { method: "PATCH" }); setNotice("Medication order ended."); await loadHistory(); }
    catch (e) { setError(failure(e)); } finally { setBusy(false); }
  }
  const add = () => {
    setError(""); setNotice("");
    setEditor({ kind: tab === "Medical records" ? "record" : tab === "Vital signs" ? "vital" : tab === "Medication" ? "medication" : tab === "Incidents" ? "incident" : "plan" });
  };
  const editorTitle = editor && ({ record: "Add medical record", vital: "Record vital signs", medication: "Record medication order", plan: "Create care plan", editPlan: "Update care plan", note: "Add care progress", outcome: "Record administration outcome", incident: "Report incident", reviewIncident: "Review incident", reviewTrend: "Review trend" }[editor.kind]);

  return <div className="health-workspace">
    <div className="health-toolbar"><label>Resident <select value={selected} disabled={busy} onChange={e => { ++historyRequest.current; setHistory(null); setError(""); setNotice(""); setSelected(e.target.value); }}>
      <option value="" disabled>Select a resident</option>{residents.map(r => <option key={r.id} value={r.id}>{r.firstName} {r.lastName}{r.room ? " · Room " + r.room.number : ""}</option>)}
    </select></label><button className="secondary-button" onClick={() => { setError(""); void loadResidents(); void loadHistory(); }}>Refresh</button></div>
    <div className="health-tabs" role="tablist">{tabs.map(t => <button role="tab" aria-selected={tab === t} key={t} onClick={() => { setTab(t); setError(""); setNotice(""); }}>{t}</button>)}</div>
    {error && <div className="inline-error" role="alert">{error}</div>}{notice && <p className="health-notice" role="status">{notice}</p>}
    {!residents.length && !loading && <p className="health-empty">No assigned residents found.</p>}
    {selected && <section className="panel health-panel">
      <div className="health-heading"><div><h2>{tab}</h2><p>Resident healthcare history</p></div>
        {(tab === "Trends" ? false : tab === "Incidents" ? role === "NURSE" : role === "DOCTOR" || tab === "Vital signs") && <button className="primary-button" onClick={add} disabled={!selected}> {tab === "Medical records" ? "Add record" : tab === "Vital signs" ? "Record vitals" : tab === "Medication" ? "Add order" : tab === "Incidents" ? "Report incident" : "Create plan"}</button>}
      </div>
      {loading && <p>Loading history…</p>}
      {!loading && history && <>
        {tab === "Medical records" && (history.records.length ? history.records.map(r => <article className="health-entry" key={r.id}>
          <strong>{titleCase(r.type)}</strong><small>{format(r.recordedAt)} · {r.author.name}</small>
          <p>{r.findings}</p>{r.assessment && <p><b>Assessment</b> {r.assessment}</p>}{r.plan && <p><b>Plan</b> {r.plan}</p>}
        </article>) : <p className="health-empty">No medical records yet.</p>)}
        {tab === "Vital signs" && history.observations.length > 0 && <VitalTrend observations={history.observations} />}
        {tab === "Vital signs" && (history.observations.length ? history.observations.map(v => <article className="health-entry" key={v.id}>
          <strong>Vital signs</strong><small>{format(v.createdAt)} · {v.author.name}</small>
          <p>{[v.systolic && v.diastolic ? `BP ${v.systolic}/${v.diastolic} mmHg` : "", v.pulse ? `Pulse ${v.pulse} bpm` : "", v.temperature ? `Temperature ${v.temperature} °C` : "", v.oxygen ? `Oxygen ${v.oxygen}%` : ""].filter(Boolean).join(" · ")}</p>
          {v.note && <p>{v.note}</p>}
        </article>) : <p className="health-empty">No vital signs recorded yet.</p>)}
        {tab === "Medication" && (history.medications.length ? history.medications.map(m => <article className="health-entry" key={m.id}>
          <strong>{m.name} · {m.dose}</strong><small>{m.frequency} · {titleCase(m.status)} · {m.doctor.name}</small>
          {m.instructions && <p>{m.instructions}</p>}<p>Starts {format(m.startAt)}{m.endAt ? " · Ends " + format(m.endAt) : ""}</p>
          {m.scheduledTimes.map(time => {
            const outcome = m.administrations.find(a => new Date(a.scheduledAt).getTime() === new Date(time).getTime());
            return <div className="health-schedule" key={time}><span>{format(time)} · {outcome ? titleCase(outcome.outcome) : "Awaiting outcome"}</span>
              {role === "NURSE" && m.status === "ACTIVE" && !outcome && <button className="secondary-button" onClick={() => { setError(""); setEditor({ kind: "outcome", id: m.id, medication: { ...m, scheduledTimes: [time] } }); }}>Record outcome</button>}
            </div>;
          })}
          {m.administrations.filter(a => a.note).map(a => <p key={a.id}>{titleCase(a.outcome)} · {a.note} · {a.author.name}</p>)}
          {role === "DOCTOR" && m.status === "ACTIVE" && <button className="secondary-button" disabled={busy} onClick={() => void endOrder(m.id)}>End order</button>}
        </article>) : <p className="health-empty">No medication orders yet.</p>)}
        {tab === "Trends" && <>
          <p className="health-empty">Descriptive flags show three successive rising or falling readings. They require staff interpretation.</p>
          {history.trends.length ? history.trends.map(t => <article className="health-entry" key={t.metric}>
            <strong>{titleCase(t.metric)} · {t.direction}</strong><small>Latest three readings</small>
            <p>{t.values.join(" → ")}</p>
            {t.review ? <p><b>Review</b> {t.review}</p> : <button className="secondary-button" onClick={() => {
              setError(""); setEditor({ kind: "reviewTrend", id: t.metric, trendId: t.latestObservationId });
            }}>Record review</button>}
          </article>) : <p className="health-empty">No trends flagged by the demonstration rule.</p>}
        </>}
        {tab === "Incidents" && (history.incidents.length ? history.incidents.map(i => <article className="health-entry" key={i.id}>
          <strong>{i.category} · {titleCase(i.status)}</strong><small>{format(i.occurredAt)} · {i.reporter.name}</small>
          <p>{i.description}</p>{i.reviewNote && <p><b>Review</b> {i.reviewNote} · {i.reviewer?.name}</p>}
          {role === "DOCTOR" && i.status === "OPEN" && <button className="secondary-button" onClick={() => { setError(""); setEditor({ kind: "reviewIncident", id: i.id }); }}>Record review</button>}
        </article>) : <p className="health-empty">No incidents recorded.</p>)}
        {tab === "Care plans" && (history.plans.length ? history.plans.map(p => <article className="health-entry" key={p.id}>
          <strong>{p.title}</strong><small>{titleCase(p.status)} · {p.doctor.name}{p.reviewAt ? " · Review " + format(p.reviewAt) : ""}</small>
          <p><b>Goals</b> {p.goals}</p><p><b>Actions</b> {p.actions}</p>
          {p.notes.map(n => <p key={n.id}>{n.note} <small>{format(n.createdAt)} · {n.author.name}</small></p>)}
          <div className="health-actions"><button className="secondary-button" onClick={() => { setError(""); setEditor({ kind: "note", id: p.id }); }}>Add progress</button>
            {role === "DOCTOR" && <button className="secondary-button" onClick={() => { setError(""); setEditor({ kind: "editPlan", id: p.id, plan: p }); }}>Edit plan</button>}</div>
        </article>) : <p className="health-empty">No care plans yet.</p>)}
      </>}
    </section>}
    {editor && <Modal title={editorTitle || "Healthcare entry"} onClose={() => { if (!busy) { setEditor(null); setError(""); } }}>
      <form className="health-form" onSubmit={save}>
        {editor.kind === "record" && <>
          <label>Record type<select name="type"><option value="CONSULTATION">Consultation</option><option value="HISTORY">Health history</option><option value="REVIEW">Review</option></select></label>
          <label>Findings<textarea name="findings" required maxLength={4000} /></label>
          <label>Assessment<textarea name="assessment" maxLength={4000} /></label><label>Plan<textarea name="plan" maxLength={4000} /></label>
        </>}
        {editor.kind === "vital" && <>
          {[["systolic", "Systolic pressure (mmHg)"], ["diastolic", "Diastolic pressure (mmHg)"], ["pulse", "Pulse (bpm)"], ["temperature", "Temperature (°C)"], ["oxygen", "Oxygen (%)"]].map(([key, label]) =>
            <label key={key}>{label}<input name={key} type="number" min={key === "temperature" ? 20 : 1} max={key === "oxygen" ? 100 : key === "temperature" ? 50 : 350} step={key === "temperature" ? "any" : 1} /></label>)}
          <label>Note<textarea name="note" maxLength={4000} /></label>
        </>}
        {editor.kind === "medication" && <>
          <label>Medication name<input name="name" required maxLength={4000} /></label><label>Prescribed dose<input name="dose" required maxLength={4000} /></label>
          <label>Frequency<input name="frequency" required maxLength={4000} /></label><label>Instructions<textarea name="instructions" maxLength={4000} /></label>
          <label>Start<input name="startAt" type="datetime-local" required defaultValue={localInput()} /></label>
          <label>End (optional)<input name="endAt" type="datetime-local" /></label><ScheduleInputs />
        </>}
        {(editor.kind === "plan" || editor.kind === "editPlan") && <>
          <label>Title<input name="title" required defaultValue={editor.plan?.title} maxLength={4000} /></label>
          <label>Goals<textarea name="goals" required defaultValue={editor.plan?.goals} maxLength={4000} /></label>
          <label>Care actions<textarea name="actions" required defaultValue={editor.plan?.actions} maxLength={4000} /></label>
          <label>Review date<input name="reviewAt" type="datetime-local" defaultValue={editor.plan?.reviewAt ? localInput(editor.plan.reviewAt) : ""} /></label>
          {editor.kind === "editPlan" && <label>Status<select name="status" defaultValue={editor.plan?.status}><option value="ACTIVE">Active</option><option value="COMPLETED">Completed</option></select></label>}
        </>}
        {editor.kind === "note" && <label>Progress note<textarea name="note" required maxLength={4000} /></label>}
        {editor.kind === "incident" && <>
          <label>Category<input name="category" required maxLength={120} /></label>
          <label>Occurred at<input name="occurredAt" type="datetime-local" required defaultValue={localInput()} /></label>
          <label>Description<textarea name="description" required maxLength={4000} /></label>
        </>}
        {editor.kind === "reviewIncident" && <label>Review note<textarea name="reviewNote" required maxLength={4000} /></label>}
        {editor.kind === "reviewTrend" && <>
          <input type="hidden" name="latestObservationId" value={editor.trendId} />
          <label>Staff review note<textarea name="note" required maxLength={4000} /></label>
        </>}
        {editor.kind === "outcome" && <>
          <p>{editor.medication?.name} · {format(editor.medication?.scheduledTimes[0])}</p>
          <input type="hidden" name="scheduledAt" value={editor.medication?.scheduledTimes[0]} />
          <label>Outcome<select name="outcome"><option value="GIVEN">Given</option><option value="NOT_GIVEN">Not given</option><option value="DECLINED">Declined</option></select></label>
          <label>Note<textarea name="note" maxLength={4000} /></label>
        </>}
        {error && <div className="inline-error" role="alert">{error}</div>}
        <div className="health-actions"><button type="button" className="secondary-button" onClick={() => { setEditor(null); setError(""); }}>Cancel</button>
          <button className="primary-button" disabled={busy}>{busy ? "Saving…" : "Save"}</button></div>
      </form>
    </Modal>}
  </div>;
}

function ScheduleInputs() {
  const [count, setCount] = useState(1);
  return <><p>Enter each scheduled administration time from the prescribed order.</p>
    {Array.from({ length: count }, (_, index) => <label key={index}>Scheduled time {index + 1}<input type="datetime-local" name="scheduledTimes" required /></label>)}
    <button type="button" className="secondary-button" onClick={() => setCount(c => c + 1)}>Add scheduled time</button>
    {count > 1 && <button type="button" className="secondary-button" onClick={() => setCount(c => c - 1)}>Remove last time</button>}
  </>;
}

function VitalTrend({ observations }: { observations: Vital[] }) {
  const [metric, setMetric] = useState<"pulse" | "temperature" | "oxygen" | "systolic" | "diastolic">("pulse");
  const units = { pulse: "bpm", temperature: "°C", oxygen: "%", systolic: "mmHg", diastolic: "mmHg" };
  const points = observations.filter(v => typeof v[metric] === "number")
    .map(v => ({ value: v[metric] as number, date: v.createdAt }))
    .sort((a, b) => new Date(a.date).getTime() - new Date(b.date).getTime());
  const min = Math.min(...points.map(p => p.value));
  const max = Math.max(...points.map(p => p.value));
  const coordinates = points.map((p, i) => ({
    x: points.length === 1 ? 160 : 12 + i * 296 / (points.length - 1),
    y: max === min ? 60 : 106 - (p.value - min) * 92 / (max - min),
  }));
  return <section className="health-trend">
    <div className="health-heading"><strong>Reading history</strong>
      <select aria-label="Vital sign for chart" value={metric} onChange={e => setMetric(e.target.value as typeof metric)}>
        {Object.keys(units).map(key => <option key={key} value={key}>{titleCase(key)} ({units[key as typeof metric]})</option>)}
      </select>
    </div>
    {points.length ? <>
      <svg viewBox="0 0 320 120" role="img" aria-label={metric + " readings from " + format(points[0].date) + " to " + format(points[points.length - 1].date)}>
        <line x1="12" x2="308" y1="110" y2="110" stroke="#dce7dc" />
        <polyline points={coordinates.map(p => p.x + "," + p.y).join(" ")} fill="none" stroke="#216c5d" strokeWidth="2" />
        {coordinates.map((p, i) => <circle key={i} cx={p.x} cy={p.y} r="3" fill="#216c5d"><title>{points[i].value} {units[metric]} · {format(points[i].date)}</title></circle>)}
      </svg>
      <small>{points.length} reading{points.length === 1 ? "" : "s"} · Range {min}–{max} {units[metric]}</small>
    </> : <p className="health-empty">No readings for this measure.</p>}
  </section>;
}
