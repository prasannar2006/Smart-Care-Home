import type { NextFunction, Request, RequestHandler, Response } from "express";
import jwt from "jsonwebtoken";
import { Role } from "@prisma/client";
import { jwtSecret } from "../config/env";

export type Claims = { sub: string; role: Role; name: string; email: string };
export type AuthRequest = Request & { user?: Claims };

export const asyncRoute = (handler: (req: AuthRequest, res: Response) => Promise<unknown>) =>
  (req: Request, res: Response, next: NextFunction) => Promise.resolve(handler(req as AuthRequest, res)).catch(next);

export const authenticate: RequestHandler = (req, res, next) => {
  const authorization = req.headers.authorization;
  if (!authorization?.startsWith("Bearer ")) return res.status(401).json({ error: "Sign in to continue." });
  try {
    (req as AuthRequest).user = jwt.verify(authorization.slice(7), jwtSecret) as unknown as Claims;
    next();
  } catch {
    return res.status(401).json({ error: "Your session has expired. Please sign in again." });
  }
};

export const requireAdmin: RequestHandler = (req, res, next) => {
  if ((req as AuthRequest).user?.role !== Role.ADMIN) return res.status(403).json({ error: "Administrator access is required." });
  next();
};

export const requireRole = (...roles: Role[]): RequestHandler => (req, res, next) => {
  if (!roles.includes((req as AuthRequest).user?.role as Role)) return res.status(403).json({ error: "Your account does not have access to this workspace." });
  next();
};

export const adminAccess: RequestHandler[] = [authenticate, requireAdmin];
