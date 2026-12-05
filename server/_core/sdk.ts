import { COOKIE_NAME, ONE_YEAR_MS } from "@shared/const";
import { ForbiddenError } from "@shared/_core/errors";
import type { User } from "@shared/types";
import { parse as parseCookieHeader } from "cookie";
import type { Request as ExpressRequest } from "express";
import { SignJWT, jwtVerify } from "jose";
import { ENV } from "./env";

/** Identificador fixo desta aplicação dentro do JWT de sessão. */
export const SESSION_APP_ID = "mercado-ctrlplay";

const isNonEmptyString = (value: unknown): value is string =>
  typeof value === "string" && value.length > 0;

export type SessionPayload = {
  openId: string;
  appId: string;
  name: string;
  email?: string | null;
};

export type AuthenticatedUser = User;

class SessionService {
  private getSessionSecret() {
    const secret = ENV.cookieSecret;
    if (!secret) throw new Error("APP_SESSION_SECRET is unavailable");
    return new TextEncoder().encode(secret);
  }

  async createSessionToken(
    openId: string,
    options: { expiresInMs?: number; name?: string; email?: string | null } = {}
  ): Promise<string> {
    const issuedAt = Date.now();
    const expiresInMs = options.expiresInMs ?? ONE_YEAR_MS;
    return new SignJWT({
      openId,
      appId: SESSION_APP_ID,
      name: options.name || "",
      email: options.email ?? null,
    })
      .setProtectedHeader({ alg: "HS256", typ: "JWT" })
      .setIssuedAt(Math.floor(issuedAt / 1000))
      .setExpirationTime(Math.floor((issuedAt + expiresInMs) / 1000))
      .sign(this.getSessionSecret());
  }

  async verifySession(cookieValue: string | undefined | null): Promise<SessionPayload | null> {
    if (!cookieValue) return null;
    try {
      const { payload } = await jwtVerify(cookieValue, this.getSessionSecret(), { algorithms: ["HS256"] });
      const { openId, appId, name, email } = payload as Record<string, unknown>;
      if (!isNonEmptyString(openId) || appId !== SESSION_APP_ID || typeof name !== "string") {
        console.warn("[Auth] Sessão com campos inválidos");
        return null;
      }
      return { openId, appId, name, email: typeof email === "string" ? email : null };
    } catch (error) {
      console.warn("[Auth] Sessão inválida ou expirada:", error instanceof Error ? error.name : "erro");
      return null;
    }
  }

  async authenticateRequest(req: ExpressRequest): Promise<AuthenticatedUser> {
    const cookies = parseCookieHeader(req.headers.cookie ?? "");
    const session = await this.verifySession(cookies[COOKIE_NAME]);
    if (!session || !session.openId.startsWith("supabase:")) {
      throw ForbiddenError("Sessão inválida");
    }
    return {
      openId: session.openId,
      name: session.name || null,
      email: session.email ?? null,
      loginMethod: "email",
    };
  }
}

export const sdk = new SessionService();
