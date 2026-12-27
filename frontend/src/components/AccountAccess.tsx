import { useState, type FormEvent } from "react";
import { request, setToken, type User } from "../services/api";
import Field from "./Field";

type Props = {
  mode: "change" | "reset";
  temporaryToken?: string;
  currentPassword?: string;
  onDone: (user?: User) => void;
  onBack: () => void;
};

export default function AccountAccess({ mode, temporaryToken, currentPassword, onDone, onBack }: Props) {
  const [step, setStep] = useState<"email" | "code">(mode === "change" ? "code" : "email");
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [busy, setBusy] = useState(false);
  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault(); setError(""); setBusy(true);
    const data = Object.fromEntries(new FormData(event.currentTarget)) as Record<string, string>;
    try {
      if (step === "email") {
        const result = await request<{ message: string }>("/auth/forgot-password", { method: "POST", body: JSON.stringify({ email: data.email }) });
        setNotice(result.message); setStep("code"); return;
      }
      if (data.newPassword !== data.confirm) throw new Error("Passwords do not match.");
      if (mode === "change") {
        const result = await request<{ token: string; user: User }>("/auth/change-password", {
          method: "POST", headers: { Authorization: "Bearer " + temporaryToken },
          body: JSON.stringify({ currentPassword, newPassword: data.newPassword }),
        });
        setToken(result.token); onDone(result.user);
      } else {
        await request("/auth/reset-password", { method: "POST", body: JSON.stringify({ code: data.code, newPassword: data.newPassword }) });
        onDone();
      }
    } catch (e) { setError(e instanceof Error ? e.message : "Unable to complete the request."); }
    finally { setBusy(false); }
  }
  return <div className="login-form-wrap" style={{ minHeight: "100vh" }}><form className="login-form access-form" onSubmit={submit}>
    <div className="eyebrow">SMART CARE HOME</div>
    <h2>{mode === "change" ? "Change your temporary password" : "Reset your password"}</h2>
    <p className="login-subtitle">{mode === "change" ? "Choose a new password to open your workspace." : step === "email" ? "Enter your account email to request a reset code." : "Enter the code from your email and choose a new password."}</p>
    {step === "email" ? <Field label="Email address" name="email" type="email" autoComplete="email" required /> : <>
      {mode === "reset" && <Field label="Reset code" name="code" required autoComplete="one-time-code" />}
      <Field label="New password" name="newPassword" type="password" autoComplete="new-password" minLength={8} required />
      <Field label="Confirm new password" name="confirm" type="password" autoComplete="new-password" minLength={8} required />
    </>}
    {notice && <p role="status">{notice}</p>}
    {error && <div className="form-error" role="alert">{error}</div>}
    <button className="primary-button" disabled={busy}>{busy ? "Please wait…" : step === "email" ? "Send reset code" : "Save password"}</button>
    <button type="button" className="link-button" onClick={onBack}>Back to sign in</button>
  </form></div>;
}
