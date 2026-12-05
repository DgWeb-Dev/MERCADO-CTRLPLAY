import type { CookieOptions, Request } from "express";
import { ENV } from "./env";

export function getSessionCookieOptions(req: Request): CookieOptions {
  // Secure em produção (HTTPS na Vercel). Em desenvolvimento local (http) o
  // cookie Secure seria descartado pelo navegador, então só exige HTTPS quando
  // a requisição realmente chegou por HTTPS.
  const forwardedProto = String(req.headers?.["x-forwarded-proto"] ?? "").split(",")[0]?.trim();
  const isHttps = req.protocol === "https" || forwardedProto === "https";
  return { httpOnly: true, path: "/", sameSite: "lax", secure: ENV.isProduction || isHttps };
}
