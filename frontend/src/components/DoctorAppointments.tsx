import { useCallback, useEffect, useState, type FormEvent } from "react";
import { request } from "../services/api";
import Modal from "./Modal";
import "./healthcare.css";

type Resident = { id: string; firstName: string; lastName: string };
type Appointment = { id: string; title: string; details?: string; location?: string; startsAt: string; status: string; resident: Resident };

export default function DoctorAppointments() {
  const [residents, setResidents] = useState<Resident[]>([]);
  const [appointments, setAppointments] = useState<Appointment[]>([]);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [open, setOpen] = useState(false);
  const [error, setError] = useState("");
  const load = useCallback(async () => {
    setLoading(true); setError("");
    try {
      const [r, a] = await Promise.all([
        request<{ residents: Resident[] }>("/healthcare/residents"),
        request<{ appointments: Appointment[] }>("/healthcare/appointments"),
      ]);
      setResidents(r.residents); setAppointments(a.appointments);
    } catch (e) { setError(e instanceof Error ? e.message : "Could not load appointments."); }
    finally { setLoading(false); }
  }, []);
  useEffect(() => { void load(); }, [load]);

  async function save(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    const value = (key: string) => String(form.get(key) || "").trim();
    setBusy(true); setError("");
    try {
      await request("/healthcare/appointments", { method: "POST", body: JSON.stringify({
        residentId: value("residentId"), title: value("title"), startsAt: new Date(value("startsAt")).toISOString(),
        details: value("details") || undefined, location: value("location") || undefined,
      }) });
      setOpen(false); await load();
    } catch (e) { setError(e instanceof Error ? e.message : "Could not save appointment."); }
    finally { setBusy(false); }
  }
  async function update(id: string, status: "COMPLETED" | "CANCELLED") {
    if (!window.confirm("Mark this appointment " + status.toLowerCase() + "?")) return;
    setBusy(true); setError("");
    try { await request("/healthcare/appointments/" + id, { method: "PATCH", body: JSON.stringify({ status }) }); await load(); }
    catch (e) { setError(e instanceof Error ? e.message : "Could not update appointment."); }
    finally { setBusy(false); }
  }

  return <section className="panel health-panel">
    <div className="health-heading"><div><h2>Resident appointments</h2><p>Consultations and follow-ups</p></div>
      <button className="primary-button" disabled={!residents.length || busy} onClick={() => { setError(""); setOpen(true); }}>Schedule appointment</button></div>
    {error && <div className="inline-error" role="alert">{error}</div>}
    {loading && <p>Loading appointments…</p>}
    {!loading && !appointments.length && <p className="health-empty">No appointments found.</p>}
    {appointments.map(a => <article className="health-entry" key={a.id}><strong>{a.title}</strong>
      <small>{a.resident.firstName} {a.resident.lastName} · {new Date(a.startsAt).toLocaleString()} · {a.status}</small>
      {a.location && <p>{a.location}</p>}{a.details && <p>{a.details}</p>}
      {a.status === "SCHEDULED" && <div className="health-actions">
        <button className="secondary-button" disabled={busy} onClick={() => void update(a.id, "COMPLETED")}>Complete</button>
        <button className="secondary-button" disabled={busy} onClick={() => void update(a.id, "CANCELLED")}>Cancel</button>
      </div>}
    </article>)}
    {open && <Modal title="Schedule appointment" onClose={() => { if (!busy) { setOpen(false); setError(""); } }}>
      <form className="health-form" onSubmit={save}>
        <label>Resident<select name="residentId" required>{residents.map(r => <option value={r.id} key={r.id}>{r.firstName} {r.lastName}</option>)}</select></label>
        <label>Title<input name="title" required maxLength={120} /></label>
        <label>Date and time<input name="startsAt" type="datetime-local" required /></label>
        <label>Location<input name="location" maxLength={120} /></label>
        <label>Details<textarea name="details" maxLength={4000} /></label>
        {error && <div className="inline-error" role="alert">{error}</div>}
        <div className="health-actions"><button type="button" className="secondary-button" onClick={() => setOpen(false)}>Close</button>
          <button className="primary-button" disabled={busy}>{busy ? "Saving…" : "Save"}</button></div>
      </form>
    </Modal>}
  </section>;
}
