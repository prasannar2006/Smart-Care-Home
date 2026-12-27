import { useCallback, useEffect, useState, type FormEvent } from "react";
import {
  Activity as ActivityIcon, ArrowDownToLine, ArrowRight, ArrowUpRight, BedDouble, Bell, CalendarDays,
  Check, ClipboardList, Heart, Home, LogOut, Menu, MoreHorizontal, Plus, Search,
  ShieldCheck, Sparkles, Users, UserRound,
} from "lucide-react";
import { getToken, request, setToken, type Activity, type Dashboard, type Resident, type Room, type User } from "./services/api";
import Modal from "./components/Modal";
import Field from "./components/Field";
import AccountAccess from "./components/AccountAccess";
import DoctorDashboard from "./pages/DoctorDashboard";
import NursingManagerDashboard from "./pages/NursingManagerDashboard";

type Page = "Overview" | "Residents" | "Team & roles" | "Rooms" | "Reports" | "Audit log";
const navItems: { label: Page; icon: typeof Home }[] = [
  { label: "Overview", icon: Home }, { label: "Residents", icon: UserRound }, { label: "Team & roles", icon: Users },
  { label: "Rooms", icon: BedDouble }, { label: "Reports", icon: ClipboardList }, { label: "Audit log", icon: ActivityIcon },
];
const fmtDate = (value: string | Date) => new Intl.DateTimeFormat("en-GB", { day: "2-digit", month: "short", year: "numeric" }).format(new Date(value));
const initials = (name: string) => name.split(" ").map(part => part[0]).slice(0, 2).join("").toUpperCase();

export default function App() {
  const [user, setUser] = useState<User | null>(null);
  const [booting, setBooting] = useState(Boolean(getToken()));
  const [page, setPage] = useState<Page>("Overview");
  const [sidebarOpen, setSidebarOpen] = useState(false);
  const [passwordModalOpen, setPasswordModalOpen] = useState(false);
  const logout = useCallback(() => { setToken(null); setUser(null); }, []);

  useEffect(() => {
    const handle = () => logout();
    window.addEventListener("smartcare:logout", handle);
    if (getToken()) request<{ user: User }>("/auth/me").then(({ user: found }) => setUser(found)).catch(logout).finally(() => setBooting(false));
    return () => window.removeEventListener("smartcare:logout", handle);
  }, [logout]);

  if (booting) return <div className="boot"><span className="brand-mark"><Heart size={15} /></span><span>Opening your workspace…</span></div>;
  if (!user) return <Login onLogin={setUser} />;
  if (user.role === "DOCTOR") return <DoctorDashboard user={user} onLogout={logout} />;
  if (user.role === "NURSE") return <NursingManagerDashboard user={user} onLogout={logout} />;
  if (user.role !== "ADMIN") return <div className="empty-state"><span className="brand-mark"><Heart size={15} /></span><h2>This account uses the mobile app</h2><p>Resident and family accounts should use the mobile workspace.</p><button className="primary-button" onClick={logout}>Sign out</button></div>;
  return <div className="app-shell">
    <aside className={`sidebar ${sidebarOpen ? "sidebar-open" : ""}`}>
      <div className="brand"><span className="brand-mark"><Heart size={15} fill="currentColor" /></span><span>Smart Care Home</span><span className="brand-admin">ADMIN</span></div>
      <div className="side-caption">CARE, WITH CONFIDENCE</div>
      <div className="side-home">Smart care home<br /><span>Care, connected.</span></div>
      <div className="side-caption workspace-label">WORKSPACE</div>
      <nav className="nav-list">{navItems.map(item => <button key={item.label} onClick={() => { setPage(item.label); setSidebarOpen(false); }} className={`nav-item ${page === item.label ? "active" : ""}`}><item.icon size={16} strokeWidth={1.8} /><span>{item.label}</span>{item.label === "Residents" && <span className="nav-arrow">›</span>}</button>)}</nav>
      <div className="sidebar-spacer" />
      <div className="help-card"><div className="help-icon"><ShieldCheck size={14} /></div><div><strong>Here to help</strong><p>Keep your care home running smoothly.</p><button onClick={() => setPage("Audit log")}>View recent activity <ArrowRight size={11} /></button></div></div>
      <div className="profile-card"><div className="avatar avatar-dark">{initials(user.name)}</div><div className="profile-text"><strong>{user.name}</strong><button className="profile-password-link" onClick={() => setPasswordModalOpen(true)}>Change password</button></div><button className="icon-button dark-icon" aria-label="Sign out" title="Sign out" onClick={logout}><LogOut size={15} /></button></div>
    </aside>
    {sidebarOpen && <button className="mobile-shade" aria-label="Close navigation" onClick={() => setSidebarOpen(false)} />}
    <main className="main-area">
      <header className="topbar"><button className="mobile-menu icon-button" onClick={() => setSidebarOpen(true)} aria-label="Open navigation"><Menu size={19} /></button><div className="crumb">Admin workspace <span>/</span> <b>{page}</b></div><div className="top-actions"><div className="connection"><i /> All systems operational</div><button className="icon-button notification" aria-label="Notifications"><Bell size={17} /><i /></button><div className="top-date">{new Intl.DateTimeFormat("en-GB", { weekday: "long", day: "numeric", month: "short", year: "numeric" }).format(new Date())}</div><div className="avatar avatar-light">{initials(user.name)}</div></div></header>
      <div className="content-area"><PageContent page={page} user={user} onNavigate={setPage} /></div>
    </main>
    {passwordModalOpen && <ChangePassword onClose={() => setPasswordModalOpen(false)} />}
  </div>;
}

function Login({ onLogin }: { onLogin: (user: User) => void }) {
  const [role, setRole] = useState<User["role"]>("ADMIN");
  const [email, setEmail] = useState("admin@smartcarehome.local");
  const [password, setPassword] = useState("ChangeMe123!");
  const [show, setShow] = useState(false);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const [accessMode, setAccessMode] = useState<"change" | "reset" | null>(null);
  const [temporaryToken, setTemporaryToken] = useState("");
  async function submit(event: FormEvent) {
    event.preventDefault(); setBusy(true); setError("");
    try {
      const result = await request<{ token: string; user: User; requiresPasswordChange: boolean }>("/auth/login", { method: "POST", body: JSON.stringify({ email, password, role }) });
      if (result.requiresPasswordChange) { setTemporaryToken(result.token); setAccessMode("change"); return; }
      setToken(result.token); onLogin(result.user);
    } catch (e) { setError(e instanceof Error ? e.message : "Unable to sign in."); } finally { setBusy(false); }
  }
  if (accessMode) return <AccountAccess mode={accessMode} temporaryToken={temporaryToken} currentPassword={password}
    onDone={user => { setAccessMode(null); setTemporaryToken(""); setPassword(""); if (user) onLogin(user); else setError("Password reset. Please sign in."); }}
    onBack={() => { setAccessMode(null); setTemporaryToken(""); setPassword(""); }} />;
  return <div className="login-page">
    <section className="login-story"><div className="login-brand"><span className="brand-mark"><Heart size={15} fill="currentColor" /></span>Smart Care Home</div><div className="story-copy"><div className="eyebrow light">BUILT AROUND PEOPLE</div><h1>More time for<br />what matters.</h1><p>One place for your team, your residents<br className="desktop-only" /> and the people who care about them.</p><div className="story-card"><div className="eyebrow light">CARE, CONNECTED.</div><h2>A little closer.<br />A lot more connected.</h2><div className="story-foot"><Sparkles size={13} /> Thoughtful tools for everyday care.</div></div></div><div className="story-bottom">Care with confidence. Every day.<br /><span>KATHMANDU, NEPAL</span></div></section>
    <section className="login-form-wrap"><form className="login-form" onSubmit={submit}><div className="eyebrow">YOUR CARE WORKSPACE</div><h2>Welcome back</h2><p className="login-subtitle">Sign in to your Smart Care Home workspace.</p><label className="form-label">I’m signing in as</label><div className="role-tabs"><button type="button" className={role === "ADMIN" ? "selected" : ""} onClick={() => { setRole("ADMIN"); setEmail("admin@smartcarehome.local"); setError(""); }}>Admin</button><button type="button" className={role === "DOCTOR" ? "selected" : ""} onClick={() => { setRole("DOCTOR"); setEmail("arun.shrestha@smartcarehome.local"); setError(""); }}>Doctor</button><button type="button" className={role === "NURSE" ? "selected" : ""} onClick={() => { setRole("NURSE"); setEmail("sita.gurung@smartcarehome.local"); setError(""); }}>Nursing manager</button><button type="button" className={role === "FAMILY" ? "selected" : ""} onClick={() => { setRole("FAMILY"); setEmail(""); setError(""); }}>Family</button></div><label className="form-label" htmlFor="login-email">Email address</label><div className="input-wrap"><span className="input-icon">✉</span><input id="login-email" type="email" autoComplete="username" required value={email} onChange={e => setEmail(e.target.value)} placeholder="Your work email" /></div><div className="password-label"><label className="form-label" htmlFor="login-password">Password</label><button type="button" className="link-button" onClick={() => { setError(""); setAccessMode("reset"); }}>Forgot password?</button></div><div className="input-wrap"><span className="input-icon">♙</span><input id="login-password" type={show ? "text" : "password"} autoComplete="current-password" required value={password} onChange={e => setPassword(e.target.value)} placeholder="Enter your password" /><button type="button" className="password-toggle" aria-label={show ? "Hide password" : "Show password"} onClick={() => setShow(v => !v)}>{show ? "◉" : "◎"}</button></div>{error && <div className="form-error" role="alert">{error}</div>}<button className="primary-button login-submit" disabled={busy}>{busy ? "Signing in…" : `Sign in as ${role === "NURSE" ? "Nursing manager" : role === "DOCTOR" ? "Doctor" : "Admin"}`}<ArrowRight size={15} /></button><div className="secure-note"><ShieldCheck size={13} /> Secure access. Your data opens the right workspace.</div><div className="login-help">Need access? Contact your care home administrator.</div></form></section>
  </div>;
}

function PageContent({ page, user, onNavigate }: { page: Page; user: User; onNavigate: (page: Page) => void }) {
  const [dashboard, setDashboard] = useState<Dashboard | null>(null);
  const [error, setError] = useState("");
  const load = useCallback(async () => {
    try { const data = await request<Dashboard>("/admin/dashboard"); setDashboard(data); setError(""); }
    catch (e) { setError(e instanceof Error ? e.message : "Could not load the dashboard."); }
  }, []);
  useEffect(() => { load(); }, [load]);
  if (error && !dashboard) return <div className="empty-state"><span className="brand-mark"><ActivityIcon size={16} /></span><h2>Can’t reach the workspace yet</h2><p>{error}. Check the API and database, then retry.</p><button className="primary-button" onClick={load}>Try again <ArrowRight size={14} /></button></div>;
  const header = <div className="page-heading"><div><div className="eyebrow">{page === "Overview" ? "LAKSHMI, NEPAL" : "ADMIN WORKSPACE"}</div><h1>{page === "Overview" ? "Your home, at a glance." : page}</h1><p>{page === "Overview" ? "A clear picture of your residents, your team and today’s priorities." : pageDescription(page)}</p></div><button className="primary-button" onClick={() => page === "Residents" ? document.dispatchEvent(new Event("open:resident")) : page === "Team & roles" ? document.dispatchEvent(new Event("open:user")) : page === "Rooms" ? document.dispatchEvent(new Event("open:room")) : onNavigate("Residents")}><Plus size={15} />{page === "Overview" ? "Add a resident" : page === "Residents" ? "Add resident" : page === "Team & roles" ? "Add team member" : page === "Rooms" ? "Add room" : "View residents"}<ArrowRight size={13} /></button></div>;
  if (!dashboard) return <><div className="page-heading"><div><div className="eyebrow">ADMIN WORKSPACE</div><h1>Getting your home ready…</h1><p>Loading the latest overview.</p></div></div><div className="skeleton" /></>;
  return <>{header}{page === "Overview" && <Overview dashboard={dashboard} user={user} onNavigate={onNavigate} onRefresh={load} />}{page === "Residents" && <Residents onChanged={load} />}{page === "Team & roles" && <Team onChanged={load} />}{page === "Rooms" && <Rooms onChanged={load} />}{page === "Reports" && <Reports dashboard={dashboard} />}{page === "Audit log" && <AuditLog />}</>;
}

function pageDescription(page: Page) { return ({ "Residents": "Resident profiles, room allocation and admission details.", "Team & roles": "Manage accounts and access for the people who provide care.", "Rooms": "Keep room capacity and resident allocation up to date.", "Reports": "A quick operational summary for your care home.", "Audit log": "A record of recent changes in your workspace." } as Record<Page, string>)[page]; }

function Overview({ dashboard, user, onNavigate, onRefresh }: { dashboard: Dashboard; user: User; onNavigate: (page: Page) => void; onRefresh: () => void }) {
  const metrics = [
    { label: "Residents", value: dashboard.metrics.residents, meta: "active residents", icon: UserRound, page: "Residents" as Page, tint: "mint" },
    { label: "Team on shift", value: dashboard.metrics.staff, meta: "active care staff", icon: Users, page: "Team & roles" as Page, tint: "lavender" },
    { label: "Rooms in use", value: `${dashboard.metrics.occupiedRooms}/${dashboard.metrics.rooms}`, meta: "allocated rooms", icon: BedDouble, page: "Rooms" as Page, tint: "sand" },
    { label: "Family updates", value: dashboard.metrics.accounts, meta: "accounts in workspace", icon: Heart, page: "Team & roles" as Page, tint: "rose" },
  ];
  const name = user.name.split(" ")[0];
  return <div className="overview-content"><section className="welcome-banner"><div><div className="eyebrow light">THOUGHTFUL ADMINISTRATION</div><h2>Care that feels like family.</h2><p>Your home is bringing people and care together, one detail at a time.</p></div><div className="welcome-badge"><div><Check size={14} /></div><span>Workspace<br /><b>looking good</b></span></div></section>
    <div className="metric-grid">{metrics.map(item => <button key={item.label} className="metric-card" onClick={() => onNavigate(item.page)}><div className={`metric-icon ${item.tint}`}><item.icon size={16} /></div><div className="metric-label">{item.label}<ArrowUpRight size={12} /></div><div className="metric-number">{item.value}</div><div className="metric-meta">{item.meta}</div></button>)}</div>
    <div className="dashboard-grid"><section className="panel attention-panel"><div className="panel-head"><div><h3>Residents needing attention</h3><p>Small details that help us care well.</p></div><button className="text-action" onClick={() => onNavigate("Residents")}>View residents <ArrowRight size={12} /></button></div><div className="attention-list">{dashboard.residentsNeedingAttention.length ? dashboard.residentsNeedingAttention.map((resident, i) => <div className="attention-row" key={resident.id}><div className={`resident-avatar tone-${i}`}>{initials(`${resident.firstName} ${resident.lastName}`)}</div><div className="resident-summary"><strong>{resident.firstName} {resident.lastName}</strong><span>{resident.room?.number ? `Room ${resident.room.number}` : "Room unassigned"} · {resident.careNote || "No note added"}</span></div><span className={`priority priority-${i}`}>{["Review", "Follow up", "Monitor"][i % 3]}</span></div>) : <div className="small-empty">No resident notes to review.</div>}</div><button className="panel-footer-action" onClick={() => onNavigate("Residents")}>Open resident list <ArrowRight size={13} /></button></section>
      <section className="panel priorities-panel"><div className="panel-head"><div><h3>Today’s priorities</h3><p>A few things worth a look.</p></div><span className="date-chip"><CalendarDays size={12} /> Today</span></div><div className="priority-tasks"><div><span className="task-check"><Check size={11} /></span><span><b>Review resident notes</b><small>Keep care information current</small></span><button onClick={() => onNavigate("Residents")}>Open</button></div><div><span className="task-check"><Check size={11} /></span><span><b>Check room allocation</b><small>{dashboard.unassignedResidents.length ? `${dashboard.unassignedResidents.length} residents need a room` : "All active residents assigned"}</small></span><button onClick={() => onNavigate("Rooms")}>Review</button></div><div><span className="task-check muted"><Users size={11} /></span><span><b>Team access</b><small>Review roles and active accounts</small></span><button onClick={() => onNavigate("Team & roles")}>Manage</button></div></div></section>
      <section className="panel home-activity"><div className="panel-head"><div><h3>Home activity</h3><p>Recent updates in your workspace</p></div><button className="text-action" onClick={() => onNavigate("Audit log")}>See all <ArrowRight size={12} /></button></div><div className="activity-pills">{dashboard.recentActivity.slice(0, 3).map((activity, i) => <div className="activity-pill" key={activity.id}><span className={`activity-dot dot-${i}`} /><div><b>{activity.summary}</b><small>{activity.actor?.name || "System"} · {relativeTime(activity.createdAt)}</small></div></div>)}</div></section>
      <section className="panel shift-panel"><div className="panel-head"><div><h3>Team & roles</h3><p>Workspace access at a glance</p></div><Users size={15} className="quiet-icon" /></div><div className="shift-stat"><strong>{dashboard.metrics.staff}</strong><span>active care staff<br />across this home</span></div><div className="shift-avatars"><span className="avatar-mini">SG</span><span className="avatar-mini peach">AS</span><span className="avatar-mini blue">MT</span><button onClick={() => onNavigate("Team & roles")}>View team <ArrowRight size={12} /></button></div></section></div>
    <div className="overview-bottom"><span>SMART CARE HOME · ADMIN</span><span>Good morning, {name}. <button onClick={onRefresh}>Refresh overview</button></span></div>
  </div>;
}
function relativeTime(value: string) { const minutes = Math.max(0, Math.round((Date.now() - new Date(value).getTime()) / 60000)); return minutes < 1 ? "just now" : minutes < 60 ? `${minutes}m ago` : minutes < 1440 ? `${Math.floor(minutes / 60)}h ago` : fmtDate(value); }

function Residents({ onChanged }: { onChanged: () => void }) {
  const [feedback, setFeedback] = useState(""); const [rows, setRows] = useState<Resident[]>([]); const [rooms, setRooms] = useState<Room[]>([]); const [query, setQuery] = useState(""); const [modal, setModal] = useState<Resident | "new" | null>(null); const [busy, setBusy] = useState(false); const [error, setError] = useState("");
  const load = useCallback(async () => { try { const [r, rm] = await Promise.all([request<{ residents: Resident[] }>(`/admin/residents${query ? `?q=${encodeURIComponent(query)}` : ""}`), request<{ rooms: Room[] }>("/admin/rooms")]); setRows(r.residents); setRooms(rm.rooms); } catch (e) { setError(errorText(e)); } }, [query]);
  useEffect(() => { load(); }, [load]);
  useEffect(() => { const open = () => setModal("new"); document.addEventListener("open:resident", open); return () => document.removeEventListener("open:resident", open); }, []);
  async function save(event: FormEvent<HTMLFormElement>) { event.preventDefault(); setBusy(true); setError(""); const data = Object.fromEntries(new FormData(event.currentTarget)); try { const result = await request<{ emailDelivered?: boolean }>(`/admin/residents${modal === "new" ? "" : `/${modal!.id}`}`, { method: modal === "new" ? "POST" : "PUT", body: JSON.stringify(data) });
    if (modal === "new") setFeedback(result.emailDelivered ? "Resident created and login email delivered or captured." : "Resident created. Email delivery failed. Use Send login to retry.");
    setModal(null); await load(); onChanged(); } catch (e) { setError(errorText(e)); } finally { setBusy(false); } }
  async function sendLogin(row: Resident) {
    if (!window.confirm("Issue a new temporary password and invalidate the current login?")) return;
    try { const result = await request<{ emailDelivered: boolean }>(`/admin/residents/${row.id}/send-login`, { method: "POST" });
      setFeedback(result.emailDelivered ? "Login email delivered or captured." : "Email delivery failed. Check mail settings and retry."); await load();
    } catch (e) { setError(errorText(e)); }
  }
  async function archive(row: Resident) { if (!window.confirm(`Archive ${row.firstName} ${row.lastName}?`)) return; try { await request(`/admin/residents/${row.id}`, { method: "DELETE" }); await load(); onChanged(); } catch (e) { setError(errorText(e)); } }
  return <><div className="toolbar"><div className="searchbox"><Search size={15} /><input value={query} onChange={e => setQuery(e.target.value)} placeholder="Search residents" /></div><span className="result-count">{rows.length} residents</span><button className="secondary-button" onClick={() => csvDownload("residents.csv", ["Name,Email,Room,Status", ...rows.map(r => `${r.firstName} ${r.lastName},${r.email ?? ""},${r.room?.number ?? "Unassigned"},${r.status}`)].join("\n"))}><ArrowDownToLine size={14} /> Export</button></div>
    {feedback && <p role="status">{feedback}</p>}{error && <div className="inline-error">{error}</div>}<div className="table-wrap"><table><thead><tr><th>RESIDENT</th><th>ROOM</th><th>ADMISSION</th><th>CARE NOTE</th><th>STATUS</th><th /></tr></thead><tbody>{rows.map(row => <tr key={row.id}><td><div className="table-person"><div className="resident-avatar tone-1">{initials(`${row.firstName} ${row.lastName}`)}</div><div><strong>{row.firstName} {row.lastName}</strong><small>{row.email || row.phone || "No contact details"}</small></div></div></td><td>{row.room?.number ? <><strong>{row.room.number}</strong><small className="table-sub">{row.room.wing}</small></> : <span className="unassigned">Unassigned</span>}</td><td>{fmtDate(row.admissionDate || new Date())}</td><td><span className="truncate-note">{row.careNote || "—"}</span></td><td><span className={`status-badge ${row.status === "ACTIVE" ? "status-active" : "status-inactive"}`}><i />{row.status === "ACTIVE" ? "Active" : "Archived"}</span></td><td><div className="row-actions"><button onClick={() => setModal(row)}>Edit</button>{row.status === "ACTIVE" && row.email && <button onClick={() => sendLogin(row)}>Send login</button>}{row.status === "ACTIVE" && <button className="danger-link" onClick={() => archive(row)}>Archive</button>}</div></td></tr>)}</tbody></table>{!rows.length && <div className="table-empty">No residents found. Add a resident to get started.</div>}</div>
    {modal && <Modal title={modal === "new" ? "Add a resident" : "Edit resident"} onClose={() => setModal(null)}><form className="form-grid" onSubmit={save}><Field label="First name" required name="firstName" defaultValue={modal === "new" ? "" : modal.firstName} /><Field label="Last name" required name="lastName" defaultValue={modal === "new" ? "" : modal.lastName} /><Field label="Email" required={modal === "new"} name="email" type="email" defaultValue={modal === "new" ? "" : modal.email || ""} /><Field label="Phone" name="phone" defaultValue={modal === "new" ? "" : modal.phone || ""} /><Field label="Date of birth" name="dateOfBirth" type="date" defaultValue={modal === "new" || !modal.dateOfBirth ? "" : modal.dateOfBirth.slice(0, 10)} /><label className="field"><span>Room</span><select name="roomId" defaultValue={modal === "new" ? "" : modal.roomId || ""}><option value="">Unassigned</option>{rooms.map(room => <option key={room.id} value={room.id}>{room.number} · {room.wing} ({room.occupied || 0}/{room.capacity})</option>)}</select></label><label className="field"><span>Care note</span><textarea name="careNote" rows={3} defaultValue={modal === "new" ? "" : modal.careNote || ""} placeholder="A short operational note" /></label>{error && <div className="form-error span-all">{error}</div>}<div className="modal-actions span-all"><button type="button" className="secondary-button" onClick={() => setModal(null)}>Cancel</button><button className="primary-button" disabled={busy}>{busy ? "Saving…" : "Save resident"}</button></div></form></Modal>}
  </>;
}

function Team({ onChanged }: { onChanged: () => void }) {
  const [feedback, setFeedback] = useState(""); const [rows, setRows] = useState<User[]>([]); const [query, setQuery] = useState(""); const [modal, setModal] = useState<User | "new" | null>(null); const [busy, setBusy] = useState(false); const [error, setError] = useState("");
  const load = useCallback(async () => { try { const result = await request<{ users: User[] }>(`/admin/users${query ? `?q=${encodeURIComponent(query)}` : ""}`); setRows(result.users); } catch (e) { setError(errorText(e)); } }, [query]); useEffect(() => { load(); }, [load]);
  useEffect(() => { const open = () => setModal("new"); document.addEventListener("open:user", open); return () => document.removeEventListener("open:user", open); }, []);
  async function save(event: FormEvent<HTMLFormElement>) { event.preventDefault(); setBusy(true); setError(""); const data = Object.fromEntries(new FormData(event.currentTarget)); try { const result = await request<{ emailDelivered?: boolean }>(`/admin/users${modal === "new" ? "" : `/${modal!.id}`}`, { method: modal === "new" ? "POST" : "PUT", body: JSON.stringify(data) });
    if (modal === "new") setFeedback(result.emailDelivered ? "Account created and login email delivered or captured." : "Account created. Email delivery failed. Use Send login to retry.");
    setModal(null); await load(); onChanged(); } catch (e) { setError(errorText(e)); } finally { setBusy(false); } }
  async function sendLogin(person: User) {
    if (!window.confirm("Issue a new temporary password and invalidate the current login?")) return;
    try { const result = await request<{ emailDelivered: boolean }>(`/admin/users/${person.id}/send-login`, { method: "POST" });
      setFeedback(result.emailDelivered ? "Login email delivered or captured." : "Email delivery failed. Check mail settings and retry.");
    } catch (e) { setError(errorText(e)); }
  }
  async function changeStatus(person: User) { const status = person.status === "ACTIVE" ? "INACTIVE" : "ACTIVE"; try { await request(`/admin/users/${person.id}`, { method: "PUT", body: JSON.stringify({ name: person.name, email: person.email, role: person.role, status }) }); await load(); onChanged(); } catch (e) { setError(errorText(e)); } }
  return <><div className="toolbar"><div className="searchbox"><Search size={15} /><input value={query} onChange={e => setQuery(e.target.value)} placeholder="Search team" /></div><span className="result-count">{rows.length} accounts</span></div>{feedback && <p role="status">{feedback}</p>}{error && <div className="inline-error">{error}</div>}<div className="table-wrap"><table><thead><tr><th>TEAM MEMBER</th><th>ROLE</th><th>ACCESS</th><th>JOINED</th><th /></tr></thead><tbody>{rows.map(person => <tr key={person.id}><td><div className="table-person"><div className="avatar avatar-light">{initials(person.name)}</div><div><strong>{person.name}</strong><small>{person.email}</small></div></div></td><td><span className={`role-badge role-${person.role.toLowerCase()}`}>{roleLabel(person.role)}</span></td><td><span className={`status-badge ${person.status === "ACTIVE" ? "status-active" : "status-inactive"}`}><i />{person.status === "ACTIVE" ? "Active" : "Inactive"}</span></td><td>{person.createdAt ? fmtDate(person.createdAt) : "—"}</td><td><div className="row-actions"><button onClick={() => setModal(person)}>Edit</button>{person.status === "ACTIVE" && <button onClick={() => sendLogin(person)}>Send login</button>}<button onClick={() => changeStatus(person)}>{person.status === "ACTIVE" ? "Deactivate" : "Activate"}</button></div></td></tr>)}</tbody></table>{!rows.length && <div className="table-empty">No team accounts found.</div>}</div>{modal && <Modal title={modal === "new" ? "Add team member" : "Edit team member"} onClose={() => setModal(null)}><form className="form-grid" onSubmit={save}><Field label="Full name" required name="name" defaultValue={modal === "new" ? "" : modal.name} /><Field label="Email" required name="email" type="email" defaultValue={modal === "new" ? "" : modal.email} /><label className="field"><span>Role</span><select name="role" defaultValue={modal === "new" ? "NURSE" : modal.role}><option value="DOCTOR">Doctor</option><option value="NURSE">Nurse</option><option value="FAMILY">Family member</option></select></label>{modal !== "new" && <label className="field"><span>Access</span><select name="status" defaultValue={modal.status}><option value="ACTIVE">Active</option><option value="INACTIVE">Inactive</option></select></label>}{modal === "new" && <p className="span-all">A temporary password will be generated and emailed to this account.</p>}{error && <div className="form-error span-all">{error}</div>}<div className="modal-actions span-all"><button type="button" className="secondary-button" onClick={() => setModal(null)}>Cancel</button><button className="primary-button" disabled={busy}>{busy ? "Saving…" : "Save account"}</button></div></form></Modal>}</>;
}
function roleLabel(role: User["role"]) { return ({ ADMIN: "Admin", DOCTOR: "Doctor", NURSE: "Nurse", FAMILY: "Family member", RESIDENT: "Resident" } as const)[role]; }

function Rooms({ onChanged }: { onChanged: () => void }) {
  const [rooms, setRooms] = useState<Room[]>([]); const [modal, setModal] = useState<Room | "new" | null>(null); const [error, setError] = useState(""); const [busy, setBusy] = useState(false);
  const load = useCallback(async () => { try { const result = await request<{ rooms: Room[] }>("/admin/rooms"); setRooms(result.rooms); } catch (e) { setError(errorText(e)); } }, []); useEffect(() => { load(); }, [load]);
  useEffect(() => { const open = () => setModal("new"); document.addEventListener("open:room", open); return () => document.removeEventListener("open:room", open); }, []);
  async function save(event: FormEvent<HTMLFormElement>) { event.preventDefault(); setBusy(true); setError(""); const data = Object.fromEntries(new FormData(event.currentTarget)); try { await request(`/admin/rooms${modal === "new" ? "" : `/${modal!.id}`}`, { method: modal === "new" ? "POST" : "PUT", body: JSON.stringify(data) }); setModal(null); await load(); onChanged(); } catch (e) { setError(errorText(e)); } finally { setBusy(false); } }
  async function remove(room: Room) { if (!window.confirm(`Remove room ${room.number}?`)) return; try { await request(`/admin/rooms/${room.id}`, { method: "DELETE" }); await load(); onChanged(); } catch (e) { setError(errorText(e)); } }
  return <><div className="room-grid">{rooms.map(room => <article className="room-card" key={room.id}><div className="room-card-top"><div className="room-glyph"><BedDouble size={17} /></div><button className="icon-button" onClick={() => setModal(room)} aria-label={`Edit ${room.number}`}><MoreHorizontal size={18} /></button></div><div className="room-number">{room.number}</div><div className="room-wing">{room.wing}</div><div className="room-capacity"><span><b>{room.occupied || 0}</b> of {room.capacity} beds occupied</span><div className="capacity-track"><i style={{ width: `${Math.min(100, ((room.occupied || 0) / room.capacity) * 100)}%` }} /></div></div><div className="room-residents">{room.residents?.map(person => <span key={person.id}>{person.firstName} {person.lastName}</span>)}{!room.residents?.length && <span>No residents assigned</span>}</div><div className="room-card-actions"><button onClick={() => setModal(room)}>Edit room</button><button onClick={() => remove(room)} disabled={(room.occupied || 0) > 0}>Remove</button></div></article>)}{!rooms.length && <div className="table-empty">No rooms added yet.</div>}</div>{error && <div className="inline-error">{error}</div>}{modal && <Modal title={modal === "new" ? "Add a room" : `Edit ${modal.number}`} onClose={() => setModal(null)}><form className="form-grid" onSubmit={save}><Field label="Room number" required name="number" defaultValue={modal === "new" ? "" : modal.number} /><Field label="Wing" required name="wing" defaultValue={modal === "new" ? "" : modal.wing} /><Field label="Bed capacity" required name="capacity" type="number" min={1} max={8} defaultValue={modal === "new" ? "1" : String(modal.capacity)} />{error && <div className="form-error span-all">{error}</div>}<div className="modal-actions span-all"><button type="button" className="secondary-button" onClick={() => setModal(null)}>Cancel</button><button className="primary-button" disabled={busy}>{busy ? "Saving…" : "Save room"}</button></div></form></Modal>}</>;
}

function Reports({ dashboard }: { dashboard: Dashboard }) {
  const reportRows = [["Metric", "Value"], ["Active residents", String(dashboard.metrics.residents)], ["Active care staff", String(dashboard.metrics.staff)], ["Rooms", String(dashboard.metrics.rooms)], ["Occupied rooms", String(dashboard.metrics.occupiedRooms)], ["Total accounts", String(dashboard.metrics.accounts)], ["Audit events", String(dashboard.metrics.auditEvents)]];
  return <><div className="report-callout"><div className="report-icon"><ClipboardList size={19} /></div><div><h2>Care home summary</h2><p>A snapshot of current occupancy and workspace accounts.</p></div><button className="secondary-button" onClick={() => csvDownload("smart-care-home-summary.csv", reportRows.map(row => row.join(",")).join("\n"))}><ArrowDownToLine size={14} /> Download CSV</button></div><div className="report-cards">{reportRows.slice(1).map(([label, value], i) => <div className="report-card" key={label}><span>{label}</span><b>{value}</b><small>{i === 0 ? "Current active profiles" : i === 2 ? "Across all wings" : "Current workspace count"}</small></div>)}</div><section className="panel report-rooms"><div className="panel-head"><div><h3>Room occupancy</h3><p>Capacity across your care home</p></div><BedDouble size={16} className="quiet-icon" /></div>{dashboard.rooms.map(room => <div className="occupancy-row" key={room.id}><span><b>{room.number}</b><small>{room.wing}</small></span><div className="occupancy-bar"><i style={{ width: `${Math.min(100, ((room.occupied || 0) / room.capacity) * 100)}%` }} /></div><strong>{room.occupied || 0}/{room.capacity}</strong></div>)}</section></>;
}
function AuditLog() {
  const [logs, setLogs] = useState<Activity[]>([]); const [error, setError] = useState("");
  useEffect(() => { request<{ logs: Activity[] }>("/admin/audit?limit=100").then(({ logs }) => setLogs(logs)).catch(e => setError(errorText(e))); }, []);
  return <><div className="audit-intro"><div className="audit-symbol"><ShieldCheck size={17} /></div><div><strong>Administrative activity is recorded</strong><p>Sign-ins, account changes, resident records and room updates appear here.</p></div></div>{error && <div className="inline-error">{error}</div>}<div className="table-wrap"><table><thead><tr><th>ACTIVITY</th><th>ACTOR</th><th>AREA</th><th>DATE & TIME</th></tr></thead><tbody>{logs.map(log => <tr key={log.id}><td><strong>{log.summary}</strong><small className="table-sub">{log.action.replaceAll("_", " ").toLowerCase()}</small></td><td>{log.actor?.name || "System"}</td><td>{log.entity}</td><td>{new Intl.DateTimeFormat("en-GB", { dateStyle: "medium", timeStyle: "short" }).format(new Date(log.createdAt))}</td></tr>)}</tbody></table>{!logs.length && !error && <div className="table-empty">No activity recorded yet.</div>}</div></>;
}

function ChangePassword({ onClose }: { onClose: () => void }) {
  const [error, setError] = useState(""); const [success, setSuccess] = useState(""); const [busy, setBusy] = useState(false);
  async function save(event: FormEvent<HTMLFormElement>) {
    event.preventDefault(); setError(""); setSuccess("");
    const form = event.currentTarget;
    const data = Object.fromEntries(new FormData(form));
    if (data.newPassword !== data.confirmPassword) { setError("The new passwords don’t match."); return; }
    setBusy(true);
    try {
      const result = await request<{ message: string; token: string }>("/auth/change-password", { method: "POST", body: JSON.stringify({ currentPassword: data.currentPassword, newPassword: data.newPassword }) });
      setToken(result.token); setSuccess(result.message); form.reset();
    } catch (e) { setError(errorText(e)); } finally { setBusy(false); }
  }
  return <Modal title="Change your password" onClose={onClose}><form className="form-grid password-change-form" onSubmit={save}>
    <Field label="Current password" required name="currentPassword" type="password" autoComplete="current-password" />
    <Field label="New password (at least 8 characters)" required name="newPassword" type="password" minLength={8} maxLength={128} autoComplete="new-password" />
    <Field label="Confirm new password" required name="confirmPassword" type="password" minLength={8} maxLength={128} autoComplete="new-password" />
    {error && <div className="form-error span-all">{error}</div>}{success && <div className="form-success span-all">{success}</div>}
    <div className="modal-actions span-all"><button type="button" className="secondary-button" onClick={onClose}>Close</button><button className="primary-button" disabled={busy}>{busy ? "Saving…" : "Update password"}</button></div>
  </form></Modal>;
}

function csvDownload(filename: string, content: string) { const a = document.createElement("a"); a.href = URL.createObjectURL(new Blob([content], { type: "text/csv;charset=utf-8" })); a.download = filename; a.click(); URL.revokeObjectURL(a.href); }
function errorText(error: unknown) { return error instanceof Error ? error.message : "Something went wrong."; }
