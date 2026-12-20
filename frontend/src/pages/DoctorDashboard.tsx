import { useCallback, useEffect, useState } from "react";
import { Activity, ArrowRight, CalendarDays, Check, ClipboardCheck, HeartPulse, RefreshCw, Stethoscope, UserRound } from "lucide-react";
import type { User, CareTask, DoctorDashboard as DoctorData } from "../services/api";
import { request } from "../services/api";
import RoleWorkspaceShell from "../components/RoleWorkspaceShell";

const navItems = [
  { label: "My overview", icon: Activity },
  { label: "My residents", icon: UserRound },
  { label: "Appointments", icon: CalendarDays },
  { label: "Care plans", icon: ClipboardCheck },
];
type DoctorPage = typeof navItems[number]["label"];

const initials = (first: string, last: string) => `${first[0] ?? ""}${last[0] ?? ""}`.toUpperCase();
const timeLabel = (value: string | null) => value ? new Intl.DateTimeFormat("en-GB", { hour: "2-digit", minute: "2-digit" }).format(new Date(value)) : "Time to confirm";

export default function DoctorDashboard({ user, onLogout }: { user: User; onLogout: () => void }) {
  const [page, setPage] = useState<DoctorPage>("My overview");
  const [data, setData] = useState<DoctorData | null>(null);
  const [error, setError] = useState("");
  const [updating, setUpdating] = useState<string | null>(null);
  const load = useCallback(async () => {
    try { setData(await request<DoctorData>("/doctor/dashboard")); setError(""); }
    catch (e) { setError(e instanceof Error ? e.message : "Could not load your doctor workspace."); }
  }, []);
  useEffect(() => { load(); }, [load]);

  async function updateTask(task: CareTask) {
    setUpdating(task.id); setError("");
    try { await request(`/doctor/tasks/${task.id}/status`, { method: "PATCH", body: JSON.stringify({ status: "COMPLETED" }) }); await load(); }
    catch (e) { setError(e instanceof Error ? e.message : "Could not update this item."); }
    finally { setUpdating(null); }
  }

  return <RoleWorkspaceShell name={user.name} role="Doctor" workspace="Doctor workspace" activeItem={page} navItems={navItems} onNavigate={item => setPage(item as DoctorPage)} onLogout={onLogout}>
    <div className="role-page-heading"><div><div className="eyebrow">YOUR CARE WORKSPACE</div><h1>{page === "My overview" ? "Every detail. Better care." : page}</h1><p>{page === "My overview" ? "Your residents, appointments and clinical reviews in one place." : page === "My residents" ? "Residents assigned to your care team." : page === "Appointments" ? "Today’s consultations and follow-ups." : "Care plans waiting for your review."}</p></div><button className="secondary-button" onClick={load}><RefreshCw size={13} /> Refresh</button></div>
    {error && <div className="inline-error" role="alert">{error}</div>}
    {!data ? <div className="skeleton" /> : <>
      {page === "My overview" && <>
        <section className="role-welcome doctor-welcome"><div><div className="eyebrow light">DOCTOR WORKSPACE</div><h2>Every detail. Better care.</h2><p>Resident records, appointments and clinical reviews, together.</p></div><div className="role-welcome-icon"><Stethoscope size={22} /></div></section>
        <MetricCards metrics={[
          { label: "Residents under care", value: data.metrics.residents, icon: UserRound },
          { label: "Appointments today", value: data.metrics.appointmentsToday, icon: CalendarDays },
          { label: "Clinical reviews", value: data.metrics.clinicalReviews, icon: HeartPulse },
          { label: "Care plans to review", value: data.metrics.carePlansDue, icon: ClipboardCheck },
        ]} />
        <div className="role-dashboard-grid">
          <section className="panel role-panel" id="doctor-appointments"><PanelHeader title="Today’s appointments" subtitle="A quick view of your consultation schedule" action="View all" onAction={() => setPage("Appointments")} />
            <TaskList tasks={data.appointmentsToday.slice(0, 4)} actionLabel="Complete" onAction={updateTask} updating={updating} empty="No appointments scheduled for today." showTime /></section>
          <section className="panel role-panel" id="doctor-reviews"><PanelHeader title="Clinical review queue" subtitle="Recent items that need your attention" action="Review all" onAction={() => setPage("My overview")} />
            <TaskList tasks={data.clinicalReviews.slice(0, 4)} actionLabel="Mark reviewed" onAction={updateTask} updating={updating} empty="Your review queue is clear." /></section>
          <section className="panel role-panel"><PanelHeader title="Care plans to review" subtitle="Keep resident goals current" action="Open care plans" onAction={() => setPage("Care plans")} />
            <TaskList tasks={data.carePlans.slice(0, 3)} actionLabel="Complete" onAction={updateTask} updating={updating} empty="No care plans are due for review." /></section>
          <section className="panel role-panel"><PanelHeader title="My residents" subtitle="People currently under your care" action="View residents" onAction={() => setPage("My residents")} />
            <ResidentList residents={data.assignedResidents.slice(0, 4)} empty="No residents are assigned to your account yet." /></section>
        </div>
      </>}
      {page === "My residents" && <section className="panel role-panel"><PanelHeader title="My residents" subtitle={`${data.assignedResidents.length} active residents assigned to your care team`} /><ResidentList residents={data.assignedResidents} empty="No residents are assigned to your account yet." /></section>}
      {page === "Appointments" && <section className="panel role-panel"><PanelHeader title="Today’s appointments" subtitle="Review your schedule and mark completed visits" /><TaskList tasks={data.appointmentsToday} actionLabel="Complete" onAction={updateTask} updating={updating} empty="No appointments scheduled for today." showTime /></section>}
      {page === "Care plans" && <div className="role-dashboard-grid"><section className="panel role-panel"><PanelHeader title="Care plans to review" subtitle="Review the current goals and record your follow-up" /><TaskList tasks={data.carePlans} actionLabel="Complete" onAction={updateTask} updating={updating} empty="No care plans are due for review." /></section><section className="panel role-panel"><PanelHeader title="Clinical review queue" subtitle="Review recent observations and notes" /><TaskList tasks={data.clinicalReviews} actionLabel="Mark reviewed" onAction={updateTask} updating={updating} empty="Your review queue is clear." /></section></div>}
    </>}
  </RoleWorkspaceShell>;
}

function MetricCards({ metrics }: { metrics: { label: string; value: number; icon: typeof UserRound }[] }) {
  return <div className="role-metric-grid">{metrics.map((metric, index) => <div className="role-metric-card" key={metric.label}><span className={`role-metric-icon role-tint-${index}`}><metric.icon size={16} /></span><span className="role-metric-label">{metric.label}</span><strong>{metric.value}</strong><small>{index === 0 ? "Assigned residents" : index === 1 ? "On your schedule" : "Awaiting your review"}</small></div>)}</div>;
}

function PanelHeader({ title, subtitle, action, onAction }: { title: string; subtitle: string; action?: string; onAction?: () => void }) {
  return <div className="role-panel-head"><div><h2>{title}</h2><p>{subtitle}</p></div>{action && <button className="text-action" onClick={onAction}>{action}<ArrowRight size={12} /></button>}</div>;
}

function TaskList({ tasks, actionLabel, onAction, updating, empty, showTime = false }: { tasks: CareTask[]; actionLabel: string; onAction: (task: CareTask) => void; updating: string | null; empty: string; showTime?: boolean }) {
  if (!tasks.length) return <div className="role-empty"><span><Check size={15} /></span>{empty}</div>;
  return <div className="role-task-list">{tasks.map(task => <div className="role-task-row" key={task.id}><span className="role-task-time">{showTime ? timeLabel(task.dueAt) : task.type === "CLINICAL_REVIEW" ? "Review" : "Care plan"}</span><div className="role-task-copy"><strong>{task.title}</strong><span>{task.resident ? `${task.resident.firstName} ${task.resident.lastName}` : task.details}</span>{task.details && task.resident && <small>{task.details}</small>}</div><button className="role-action-button" disabled={updating === task.id} onClick={() => onAction(task)}>{updating === task.id ? "Saving…" : actionLabel}</button></div>)}</div>;
}

function ResidentList({ residents, empty }: { residents: DoctorData["assignedResidents"]; empty: string }) {
  if (!residents.length) return <div className="role-empty"><span><UserRound size={15} /></span>{empty}</div>;
  return <div className="role-resident-list">{residents.map(resident => <div className="role-resident-row" key={resident.id}><span className="resident-avatar tone-1">{initials(resident.firstName, resident.lastName)}</span><div><strong>{resident.firstName} {resident.lastName}</strong><small>{resident.room?.number ? `Room ${resident.room.number} · ${resident.room.wing}` : "Room unassigned"}</small></div><span className="role-resident-note">{resident.careNote || "No recent note"}</span></div>)}</div>;
}
