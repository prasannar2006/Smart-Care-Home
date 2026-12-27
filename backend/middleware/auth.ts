import type { NextFunction, Request, RequestHandler, Response } from "express";
import jwt from "jsonwebtoken";
import { AccountStatus, Role } from "@prisma/client";
import { jwtSecret } from "../config/env";
import { prisma } from "../config/database";

export type Claims = { sub: string; role: Role; name: string; email: string; version?: number; purpose?: "password_change" };
export type AuthRequest = Request & { user?: Claims };

export const asyncRoute = (handler: (req: AuthRequest, res: Response) => Promise<unknown>) =>
  (req: Request, res: Response, next: NextFunction) => Promise.resolve(handler(req as AuthRequest, res)).catch(next);

function checkSession(allowPasswordChange: boolean): RequestHandler {
  return async (req, res, next) => {
    const authorization = req.headers.authorization;
    if (!authorization?.startsWith("Bearer ")) return res.status(401).json({ error: "Sign in to continue." });
    let claims: Claims;
    try {
      claims = jwt.verify(authorization.slice(7), jwtSecret, { algorithms: ["HS256"] }) as Claims;
      if (!claims.sub || !claims.role) throw new Error("Invalid session");
    } catch {
      return res.status(401).json({ error: "Your session has expired. Please sign in again." });
    }
    try {
      const user = await prisma.user.findUnique({ where: { id: claims.sub }, select: { status: true, role: true, sessionVersion: true, mustChangePassword: true } });
      if (!user || user.status !== AccountStatus.ACTIVE || user.role !== claims.role || user.sessionVersion !== (claims.version ?? 0)) {
        return res.status(401).json({ error: "Your session has expired. Please sign in again." });
      }
      if (user.mustChangePassword ? (!allowPasswordChange || claims.purpose !== "password_change") : Boolean(claims.purpose)) {
        return res.status(403).json({ error: "Change your password before continuing." });
      }
      (req as AuthRequest).user = claims;
      next();
    } catch (error) { next(error); }
  };
}

export const authenticate = checkSession(false);
export const authenticateForPasswordChange = checkSession(true);
export const requireAdmin: RequestHandler = (req, res, next) => {
  if ((req as AuthRequest).user?.role !== Role.ADMIN) return res.status(403).json({ error: "Administrator access is required." });
  next();
};
export const requireRole = (...roles: Role[]): RequestHandler => (req, res, next) => {
  if (!roles.includes((req as AuthRequest).user?.role as Role)) return res.status(403).json({ error: "Your account does not have access to this workspace." });
  next();
};
export const adminAccess: RequestHandler[] = [authenticate, requireAdmin];
