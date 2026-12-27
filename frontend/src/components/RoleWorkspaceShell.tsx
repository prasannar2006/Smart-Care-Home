import { useState, type FormEvent, type ReactNode } from "react";
import { Heart, LogOut, Menu } from "lucide-react";
import type { LucideIcon } from "lucide-react";
import Modal from "./Modal";
import Field from "./Field";
import { setToken, request } from "../services/api";

export type WorkspaceNavItem = { label: string; icon: LucideIcon };

type Props = {
  name: string;
  role: string;
  workspace: string;
  activeItem: string;
  navItems: WorkspaceNavItem[];
  onNavigate: (label: string) => void;
  onLogout: () => void;
  children: ReactNode;
};

const initials = (name: string) => name.split(" ").map(part => part[0]).slice(0, 2).join("").toUpperCase();

export default function RoleWorkspaceShell({ name, role, workspace, activeItem, navItems, onNavigate, onLogout, children }: Props) {
  const [sidebarOpen, setSidebarOpen] = useState(false);
  const [passwordOpen, setPasswordOpen] = useState(false);
  return <div className="app-shell">
    <aside className={`sidebar ${sidebarOpen ? "sidebar-open" : ""}`}>
      <div className="brand"><span className="brand-mark"><Heart size={15} fill="currentColor" /></span><span>Smart Care Home</span><span className="brand-admin">{role.toUpperCase()}</span></div>
      <div className="side-caption">CARE, WITH CONFIDENCE</div>
      <div className="side-home">Smart care home<br /><span>Care, connected.</span></div>
      <div className="side-caption workspace-label">WORKSPACE</div>
      <nav className="nav-list">{navItems.map(item => <button key={item.label} onClick={() => { onNavigate(item.label); setSidebarOpen(false); }} className={`nav-item ${activeItem === item.label ? "active" : ""}`}><item.icon size={16} strokeWidth={1.8} /><span>{item.label}</span></button>)}</nav>
      <div className="sidebar-spacer" />
      <div className="help-card"><div className="help-icon"><Heart size={14} /></div><div><strong>Your care workspace</strong><p>Resident information stays within your assigned role.</p></div></div>
      <div className="profile-card"><div className="avatar avatar-dark">{initials(name)}</div><div className="profile-text"><strong>{name}</strong><button className="profile-password-link" onClick={() => setPasswordOpen(true)}>Change password</button></div><button className="icon-button dark-icon" aria-label="Sign out" title="Sign out" onClick={onLogout}><LogOut size={15} /></button></div>
    </aside>
    {sidebarOpen && <button className="mobile-shade" aria-label="Close navigation" onClick={() => setSidebarOpen(false)} />}
    <main className="main-area">
      <header className="topbar"><button className="mobile-menu icon-button" onClick={() => setSidebarOpen(true)} aria-label="Open navigation"><Menu size={19} /></button><div className="crumb">{workspace} <span>/</span> <b>{activeItem}</b></div><div className="top-actions"><div className="connection"><i /> Workspace connected</div><div className="top-date">{new Intl.DateTimeFormat("en-GB", { weekday: "long", day: "numeric", month: "short", year: "numeric" }).format(new Date())}</div><div className="avatar avatar-light">{initials(name)}</div></div></header>
      <div className="content-area">{children}</div>
    </main>
    {passwordOpen && <ChangePassword onClose={() => setPasswordOpen(false)} />}
  </div>;
}

function ChangePassword({ onClose }: { onClose: () => void }) {
  const [error, setError] = useState("");
  const [success, setSuccess] = useState("");
  const [busy, setBusy] = useState(false);
  async function save(event: FormEvent<HTMLFormElement>) {
    event.preventDefault(); setError(""); setSuccess("");
    const form = event.currentTarget;
    const data = Object.fromEntries(new FormData(form));
    if (data.newPassword !== data.confirmPassword) { setError("The new passwords don’t match."); return; }
    setBusy(true);
    try {
      const result = await request<{ message: string; token: string }>("/auth/change-password", { method: "POST", body: JSON.stringify({ currentPassword: data.currentPassword, newPassword: data.newPassword }) });
      setToken(result.token); setSuccess(result.message); form.reset();
    } catch (e) { setError(e instanceof Error ? e.message : "Could not update your password."); }
    finally { setBusy(false); }
  }
  return <Modal title="Change your password" onClose={onClose}><form className="form-grid password-change-form" onSubmit={save}>
    <Field label="Current password" required name="currentPassword" type="password" autoComplete="current-password" />
    <Field label="New password (at least 8 characters)" required name="newPassword" type="password" minLength={8} maxLength={128} autoComplete="new-password" />
    <Field label="Confirm new password" required name="confirmPassword" type="password" minLength={8} maxLength={128} autoComplete="new-password" />
    {error && <div className="form-error span-all">{error}</div>}{success && <div className="form-success span-all">{success}</div>}
    <div className="modal-actions span-all"><button type="button" className="secondary-button" onClick={onClose}>Close</button><button className="primary-button" disabled={busy}>{busy ? "Saving…" : "Update password"}</button></div>
  </form></Modal>;
}
