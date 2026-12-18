import type { Request, Response, NextFunction } from "express";
import jwt from "jsonwebtoken";
import crypto from "node:crypto";
import { db } from "./db.js";

/** JWT_SECRET from the environment, otherwise a random secret generated once and kept in the database. */
let SECRET = "";
export async function loadSecret() {
  if (process.env.JWT_SECRET) { SECRET = process.env.JWT_SECRET; return; }
  await db.run(`INSERT OR IGNORE INTO meta (key, value) VALUES ('jwt_secret', ?)`, crypto.randomBytes(48).toString("hex"));
  SECRET = (await db.get<{ value: string }>(`SELECT value FROM meta WHERE key = 'jwt_secret'`))!.value;
}
const COOKIE = "lifeos_session";

export interface AuthedRequest extends Request { userId: string }

/** The cookie is marked Secure whenever the request arrived over HTTPS (directly or via a proxy), so it works on plain http://localhost too. */
export function setSession(req: Request, res: Response, userId: string) {
  const token = jwt.sign({ sub: userId }, SECRET, { expiresIn: "30d" });
  res.cookie(COOKIE, token, {
    httpOnly: true,
    sameSite: "lax",
    secure: req.secure || process.env.FORCE_SECURE_COOKIES === "1",
    maxAge: 30 * 24 * 3600 * 1000,
    path: "/",
  });
}
export function clearSession(res: Response) { res.clearCookie(COOKIE, { path: "/" }); }

export function requireAuth(req: Request, res: Response, next: NextFunction) {
  const token = req.cookies?.[COOKIE];
  if (!token) return res.status(401).json({ error: "Not signed in" });
  try {
    const payload = jwt.verify(token, SECRET) as { sub: string };
    (req as AuthedRequest).userId = payload.sub;
    next();
  } catch {
    clearSession(res);
    res.status(401).json({ error: "Session expired" });
  }
}

/** Tiny in-memory limiter for auth endpoints (per IP). */
const hits = new Map<string, { n: number; t: number }>();
export function rateLimit(max: number, windowMs: number) {
  return (req: Request, res: Response, next: NextFunction) => {
    if (process.env.DISABLE_RATE_LIMIT === "1") return next(); // test suite only
    const key = `${req.path}:${req.ip}`;
    const now = Date.now();
    const h = hits.get(key);
    if (!h || now - h.t > windowMs) { hits.set(key, { n: 1, t: now }); return next(); }
    if (++h.n > max) return res.status(429).json({ error: "Too many attempts, try again in a few minutes" });
    next();
  };
}
