import { createHash, randomBytes } from "node:crypto";
import { mkdir, writeFile } from "node:fs/promises";
import path from "node:path";
import nodemailer from "nodemailer";
import { z } from "zod";

export const temporaryPassword = () => randomBytes(18).toString("base64url");
export const resetCode = () => randomBytes(32).toString("hex");
export const hashCode = (code: string) => createHash("sha256").update(code).digest("hex");
// bcrypt only considers the first 72 bytes.
export const newPassword = z.string().min(8, "Use at least 8 characters.").refine(
  value => Buffer.byteLength(value, "utf8") <= 72, "Use at most 72 UTF-8 bytes."
);

export async function sendAccountEmail(to: string, subject: string, text: string) {
  const mode = process.env.MAIL_MODE ?? (process.env.NODE_ENV === "production" ? "smtp" : "outbox");
  if (mode === "outbox" && process.env.NODE_ENV !== "production") {
    const dir = path.resolve(process.cwd(), ".mail-outbox");
    await mkdir(dir, { recursive: true, mode: 0o700 });
    await writeFile(path.join(dir, randomBytes(16).toString("hex") + ".json"),
      JSON.stringify({ to, subject, text, createdAt: new Date().toISOString() }, null, 2), { mode: 0o600, flag: "wx" });
    return;
  }
  if (mode !== "smtp" || !process.env.SMTP_HOST || !process.env.MAIL_FROM) throw new Error("Mail delivery is not configured.");
  const port = Number(process.env.SMTP_PORT ?? 587);
  const transport = nodemailer.createTransport({
    host: process.env.SMTP_HOST, port, secure: port === 465,
    requireTLS: port !== 465,
    ...(process.env.SMTP_USER ? { auth: { user: process.env.SMTP_USER, pass: process.env.SMTP_PASSWORD } } : {}),
  });
  await transport.sendMail({ from: process.env.MAIL_FROM, to, subject, text });
}

export async function sendWelcome(email: string, password: string, role: string) {
  const app = role === "RESIDENT" ? "Smart Care Home mobile app" : "Smart Care Home website";
  await sendAccountEmail(email, "Your Smart Care Home account",
    `Your ${app} account is ready.\nEmail: ${email}\nTemporary password: ${password}\nSign in and change your password immediately.\nIf you did not expect this account, contact your care home administrator.`);
}

// Local prototype rate limits. Use a shared store when running multiple API instances.
const windows = new Map<string, { count: number; expires: number }>();
export function limited(key: string, max: number, duration = 15 * 60_000) {
  const now = Date.now();
  if (windows.size > 10000) for (const [k, v] of windows) if (v.expires <= now) windows.delete(k);
  if (windows.size > 20000 && !windows.has(key)) return true;
  const item = windows.get(key);
  if (!item || item.expires <= now) { windows.set(key, { count: 1, expires: now + duration }); return false; }
  return ++item.count > max;
}

export async function deliverWelcome(email: string, password: string, role: string) {
  try { await sendWelcome(email, password, role); return true; }
  catch { console.error("Account welcome email delivery failed."); return false; }
}
