import { useCallback, useEffect, useState } from "react";
import { Activity, ArrowRight, BedDouble, Check, ClipboardList, Clock3, HeartHandshake, RefreshCw, Users, UserRound } from "lucide-react";
import type { CareTask, NursingDashboard as NursingData, User } from "../services/api";
import { request } from "../services/api";
import RoleWorkspaceShell from "../components/RoleWorkspaceShell";
import HealthcareWorkspace from "../components/HealthcareWorkspace";
import NurseAssignments from "../components/NurseAssignments";

const navItems = [
  { label: "Shift overview", icon: Activity },
  { label: "Residents", icon: UserRound },
  { label: "Care tasks", icon: ClipboardList },
  { label: "Assign duties", icon: Clock3 },
  { label: "Team & roles", icon: Users },
  { label: "Handover", icon: Clock3 },
  { label: "Healthcare", icon: Activity },
];
type NursingPage = typeof navItems[number]["label"];
const initials = (first: string, last: string) => `${first[0] ?? ""}${last[0] ?? ""}`.toUpperCase();
const timeLabel = (value: string | null) => value ? new Intl.DateTimeFormat("en-GB", { hour: "2-digit", minute: "2-digit" }).format(new Date(value)) : "Time to confirm";

export default function NursingManagerDashboard({ user, onLogout }: { user: User; onLogout: () => void }) {
  const [page, setPage] = useState<NursingPage>("Shift overview");
  const [data, setData] = useState<NursingData | null>(null);
  const [error, setError] = useState("");
  const [updating, setUpdating] = useState<string | null>(null);
  const load = useCallback(async () => {
    try { setData(await request<NursingData>("/nursing/dashboard")); setError(""); }
    catch (e) { setError(e instanceof Error ? e.message : "Could not load the nursing manager workspace."); }
  }, []);
  useEffect(() => { load(); }, [load]);

  async function updateTask(task: CareTask) {
    setUpdating(task.id); setError("");
    try { await request(`/nursing/tasks/${task.id}/status`, { method: "PATCH", body: JSON.stringify({ status: "COMPLETED" }) }); await load(); }
    catch (e) { setError(e instanceof Error ? e.message : "Could not update this care task."); }
    finally { setUpdating(null); }
  }

  return <RoleWorkspaceShell name={user.name} role="Nursing manager" workspace="Nursing manager workspace" activeItem={page} navItems={navItems} onNavigate={item => setPage(item as NursingPage)} onLogout={onLogout}>
    <div className="role-page-heading"><div><div className="eyebrow">LAKSHMI, NEPAL · DAY SHIFT</div><h1>{page === "Shift overview" ? `Good morning, ${user.name.split(" ")[0]}.` : page}</h1><p>{page === "Shift overview" ? "Your shift is ready. Let’s make every moment count." : page === "Residents" ? "Residents currently receiving care in your home." : page === "Care tasks" ? "The care activities due during your shift." : page === "Team & roles" ? "Care staff available across the home." : "Prepare and review notes for the next shift."}</p></div><button className="secondary-button" onClick={load}><RefreshCw size={13} /> Refresh</button></div>
    {error && <div className="inline-error" role="alert">{error}</div>}
    {page === "Healthcare" && <HealthcareWorkspace role="NURSE" />}
    {page === "Assign duties" && <NurseAssignments />}
    {!data ? <div className="skeleton" /> : <>
      {page === "Shift overview" && <>
        <section className="role-welcome nursing-welcome"><div><div className="eyebrow light">DAY SHIFT · 07:00–19:00</div><h2>Small moments. Meaningful care.</h2><p>Your team is ready to help residents feel safe, seen and supported.</p></div><div className="shift-progress"><span>Shift progress</span><strong>{data.metrics.tasksRemaining} tasks to complete</strong><div><i style={{ width: `${data.tasks.length ? Math.max(12, 100 - data.metrics.tasksRemaining * 15) : 100}%` }} /></div></div></section>
        <div className="role-metric-grid nursing-metrics">
          <Metric icon={BedDouble} label="Residents in care" value={data.metrics.residentsInCare} foot="Across this home" />
          <Metric icon={Users} label="Team on shift" value={data.metrics.teamOnShift} foot="Active care staff" />
          <Metric icon={ClipboardList} label="My tasks remaining" value={data.metrics.tasksRemaining} foot="Assigned to you" />
          <Metric icon={Clock3} label="Next handover" value={timeLabel(data.metrics.nextHandoverAt)} foot="Day shift to evening" />
        </div>
        <div className="role-dashboard-grid">
          <section className="panel role-panel"><PanelHeader title="Nurse assignments" subtitle="Schedule duties and review progress across shifts" action="Assign duties" onAction={() => setPage("Assign duties")} />
            <p className="health-empty">Choose a nurse, resident, shift and due time to schedule care.</p></section>
          <section className="panel role-panel"><PanelHeader title="Care tasks" subtitle="Your scheduled care activities" action="View all tasks" onAction={() => setPage("Care tasks")} />
            <TaskList tasks={data.tasks.filter(task => task.type === "CARE_TASK").slice(0, 5)} onAction={updateTask} updating={updating} empty="You’re up to date on assigned care tasks." /></section>
          <section className="panel role-panel"><PanelHeader title="Team on shift" subtitle="People supporting care today" action="View team" onAction={() => setPage("Team & roles")} />
            <TeamList team={data.team.slice(0, 5)} /></section>
          <section className="panel role-panel"><PanelHeader title="Handover" subtitle="Keep the next shift informed" action="Open handover" onAction={() => setPage("Handover")} />
            <HandoverList handovers={data.handovers.slice(0, 3)} /></section>
          <section className="panel role-panel"><PanelHeader title="Residents in care" subtitle="A quick look across the home" action="View residents" onAction={() => setPage("Residents")} />
            <ResidentList residents={data.residents.slice(0, 4)} /></section>
        </div>
      </>}
      {page === "Care tasks" && <section className="panel role-panel"><PanelHeader title="Care tasks" subtitle={`${data.metrics.tasksRemaining} tasks assigned to your shift`} /><TaskList tasks={data.tasks.filter(task => task.type === "CARE_TASK")} onAction={updateTask} updating={updating} empty="You’re up to date on assigned care tasks." /></section>}
      {page === "Residents" && <section className="panel role-panel"><PanelHeader title="Residents in care" subtitle={`${data.residents.length} active residents in this home`} /><ResidentList residents={data.residents} /></section>}
      {page === "Team & roles" && <section className="panel role-panel"><PanelHeader title="Team on shift" subtitle={`${data.team.length} active care staff`} /><TeamList team={data.team} /></section>}
      {page === "Handover" && <section className="panel role-panel"><PanelHeader title="Shift handover" subtitle="Upcoming handover and notes for the incoming team" /><HandoverList handovers={data.handovers} /></section>}
    </>}
  </RoleWorkspaceShell>;
}

function Metric({ icon: Icon, label, value, foot }: { icon: typeof BedDouble; label: string; value: string | number; foot: string }) {
  return <div className="role-metric-card"><span className="role-metric-icon"><Icon size={16} /></span><span className="role-metric-label">{label}</span><strong className="nursing-value">{value}</strong><small>{foot}</small></div>;
}

function PanelHeader({ title, subtitle, action, onAction }: { title: string; subtitle: string; action?: string; onAction?: () => void }) {
  return <div className="role-panel-head"><div><h2>{title}</h2><p>{subtitle}</p></div>{action && <button className="text-action" onClick={onAction}>{action}<ArrowRight size={12} /></button>}</div>;
}

function TaskList({ tasks, onAction, updating, empty }: { tasks: CareTask[]; onAction: (task: CareTask) => void; updating: string | null; empty: string }) {
  if (!tasks.length) return <div className="role-empty"><span><Check size={15} /></span>{empty}</div>;
  return <div className="role-task-list">{tasks.map(task => <div className="role-task-row" key={task.id}><span className="role-task-time">{timeLabel(task.dueAt)}</span><div className="role-task-copy"><strong>{task.title}</strong><span>{task.resident ? `${task.resident.firstName} ${task.resident.lastName}${task.resident.room?.number ? ` · Room ${task.resident.room.number}` : ""}` : task.shift || task.details}</span>{task.details && <small>{task.details}</small>}</div><button className="role-action-button" disabled={updating === task.id} onClick={() => onAction(task)}>{updating === task.id ? "Saving…" : "Complete"}</button></div>)}</div>;
}

function TeamList({ team }: { team: NursingData["team"] }) {
  if (!team.length) return <div className="role-empty"><span><Users size={15} /></span>No care staff are active yet.</div>;
  return <div className="role-team-list">{team.map(person => <div className="role-team-row" key={person.id}><span className="avatar avatar-light">{person.name.split(" ").map(part => part[0]).slice(0, 2).join("").toUpperCase()}</span><div><strong>{person.name}</strong><small>{person.role === "DOCTOR" ? "Doctor" : "Nursing team"}</small></div><i className="team-status-dot" /></div>)}</div>;
}

function ResidentList({ residents }: { residents: NursingData["residents"] }) {
  if (!residents.length) return <div className="role-empty"><span><UserRound size={15} /></span>No active residents found.</div>;
  return <div className="role-resident-list">{residents.map(resident => <div className="role-resident-row" key={resident.id}><span className="resident-avatar tone-2">{initials(resident.firstName, resident.lastName)}</span><div><strong>{resident.firstName} {resident.lastName}</strong><small>{resident.room?.number ? `Room ${resident.room.number} · ${resident.room.wing}` : "Room unassigned"}</small></div><span className="role-resident-note">{resident.careNote || "No handover note"}</span></div>)}</div>;
}

function HandoverList({ handovers }: { handovers: NursingData["handovers"] }) {
  if (!handovers.length) return <div className="role-empty"><span><HeartHandshake size={15} /></span>No handover is scheduled.</div>;
  return <div className="role-handover-list">{handovers.map(item => <article className="handover-card" key={item.id}><div className="handover-card-top"><span className="date-chip"><Clock3 size={12} /> {timeLabel(item.dueAt)}</span><span>{item.shift || "Shift handover"}</span></div><h3>{item.title}</h3><p>{item.details}</p><small>Prepared by {item.assignedTo?.name || "Care team"}</small></article>)}</div>;
}
