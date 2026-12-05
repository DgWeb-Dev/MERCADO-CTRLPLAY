import type { Application, Request, Response } from "express";
import { COOKIE_NAME, SESSION_MAX_AGE_MS } from "@shared/const";
import { getSessionCookieOptions } from "./_core/cookies";
import { sdk } from "./_core/sdk";
import { ENV, missingEnv, supabaseUrlIsValid } from "./_core/env";
import { supabaseServerHeaders } from "./_core/supabaseHeaders";

type SupabaseAuthUser = { id: string; email?: string | null; user_metadata?: { full_name?: string | null } };
type SupabaseAuthResponse = {
  access_token?: string;
  user?: SupabaseAuthUser;
  id?: string;
  email?: string | null;
  msg?: string;
  message?: string;
  error_code?: string;
  error?: string;
  error_description?: string;
};

/** Erro com status HTTP e código estável, seguro para devolver ao navegador. */
export class AuthRouteError extends Error {
  constructor(
    public readonly status: number,
    public readonly code: string,
    message: string,
  ) {
    super(message);
    this.name = "AuthRouteError";
  }
}

/** Confere a configuração do servidor sem expor nenhum valor. */
function assertConfigured() {
  const missing = missingEnv().filter(name => name !== "PICKUP_TOKEN_SECRET");
  if (missing.length > 0) {
    console.error(`[Auth] Variáveis ausentes ou vazias no ambiente: ${missing.join(", ")}`);
    throw new AuthRouteError(503, "auth_not_configured", "O serviço de login está indisponível no momento. Tente novamente mais tarde.");
  }
  if (!supabaseUrlIsValid()) {
    console.error("[Auth] SUPABASE_URL não é uma URL https válida");
    throw new AuthRouteError(503, "auth_not_configured", "O serviço de login está indisponível no momento. Tente novamente mais tarde.");
  }
}

function authEndpoint(path: string) {
  return `${ENV.supabaseUrl.replace(/\/$/, "")}/auth/v1${path}`;
}

function describeSupabaseError(data: SupabaseAuthResponse, status: number, flow: "signup" | "login"): AuthRouteError {
  const code = data.error_code ?? "";
  const text = `${data.msg ?? ""} ${data.message ?? ""} ${data.error_description ?? ""} ${data.error ?? ""}`.toLowerCase();

  if (code === "email_not_confirmed") return new AuthRouteError(403, "email_not_confirmed", "Confirme seu e-mail antes de entrar.");
  if (code === "invalid_credentials") return new AuthRouteError(401, "invalid_credentials", "E-mail ou senha inválidos.");
  if (code === "user_already_exists" || code === "email_exists") return new AuthRouteError(409, "user_exists", "Já existe uma conta com este e-mail. Entre ou recupere a senha.");
  if (code === "weak_password") return new AuthRouteError(422, "weak_password", "Senha fraca. Use uma senha mais longa e variada.");
  if (code === "signup_disabled" || code === "email_provider_disabled") return new AuthRouteError(403, "signup_disabled", "O cadastro por e-mail está desativado.");
  if (code === "over_email_send_rate_limit" || code === "over_request_rate_limit" || status === 429) {
    return new AuthRouteError(429, "rate_limited", "Muitas tentativas. Aguarde alguns minutos e tente de novo.");
  }
  // Chave do servidor recusada pelo Supabase: erro de configuração, não do usuário.
  if (text.includes("invalid api key") || text.includes("invalid jwt") || code === "bad_jwt" || code === "no_authorization" || status === 401 && flow === "signup") {
    console.error(`[Auth] O Supabase recusou a chave do servidor (status ${status}, código ${code || "n/d"}). Revise SUPABASE_SERVICE_ROLE_KEY e SUPABASE_URL na Vercel.`);
    return new AuthRouteError(503, "auth_not_configured", "O serviço de login está indisponível no momento. Tente novamente mais tarde.");
  }
  if (status >= 500) {
    console.error(`[Auth] Erro do Supabase Auth (status ${status}, código ${code || "n/d"})`);
    return new AuthRouteError(502, "supabase_error", "O serviço de login está instável. Tente novamente em instantes.");
  }
  if (flow === "login") return new AuthRouteError(401, "login_failed", "E-mail ou senha inválidos.");
  return new AuthRouteError(400, "signup_failed", "Não foi possível criar a conta com estes dados.");
}

async function supabaseAuthRequest(path: string, body: Record<string, unknown>, flow: "signup" | "login"): Promise<SupabaseAuthResponse> {
  assertConfigured();
  let httpResponse: globalThis.Response;
  try {
    httpResponse = await fetch(authEndpoint(path), {
      method: "POST",
      headers: { ...supabaseServerHeaders(ENV.supabaseServiceRoleKey), "Content-Type": "application/json" },
      body: JSON.stringify(body),
      signal: AbortSignal.timeout(15_000),
    });
  } catch (error) {
    console.error("[Auth] Falha de rede ao chamar o Supabase:", error instanceof Error ? error.name : "erro");
    throw new AuthRouteError(502, "supabase_unreachable", "Não foi possível falar com o serviço de login. Tente novamente em instantes.");
  }
  const raw = await httpResponse.text();
  let data: SupabaseAuthResponse = {};
  try { data = raw ? JSON.parse(raw) as SupabaseAuthResponse : {}; } catch { data = { msg: raw.slice(0, 200) }; }
  if (!httpResponse.ok) throw describeSupabaseError(data, httpResponse.status, flow);
  return data;
}

function getUser(data: SupabaseAuthResponse): SupabaseAuthUser {
  const user = data.user ?? (data.id ? { id: data.id, email: data.email } : undefined);
  if (!user?.id) throw new AuthRouteError(502, "supabase_error", "O serviço de login não confirmou a identidade da conta.");
  return user;
}

async function finishLogin(req: Request, res: Response, authUser: SupabaseAuthUser) {
  const openId = `supabase:${authUser.id}`;
  const name = authUser.user_metadata?.full_name?.trim() || authUser.email?.split("@")[0] || "Cliente";
  const sessionToken = await sdk.createSessionToken(openId, { name, email: authUser.email ?? null, expiresInMs: SESSION_MAX_AGE_MS });
  res.cookie(COOKIE_NAME, sessionToken, { ...getSessionCookieOptions(req), maxAge: SESSION_MAX_AGE_MS });
}

function readCredentials(req: Request) {
  const email = typeof req.body?.email === "string" ? req.body.email.trim().toLowerCase() : "";
  const password = typeof req.body?.password === "string" ? req.body.password : "";
  if (!/^\S+@\S+\.\S+$/.test(email) || email.length > 254) throw new AuthRouteError(400, "invalid_input", "Informe um e-mail válido.");
  if (password.length < 6 || password.length > 128) throw new AuthRouteError(400, "invalid_input", "A senha deve ter entre 6 e 128 caracteres.");
  return { email, password };
}

function sendError(res: Response, error: unknown, fallbackMessage: string) {
  if (error instanceof AuthRouteError) {
    return res.status(error.status).json({ ok: false, code: error.code, error: error.message });
  }
  console.error("[Auth] Erro inesperado:", error instanceof Error ? `${error.name}: ${error.message}` : "erro desconhecido");
  return res.status(500).json({ ok: false, code: "internal_error", error: fallbackMessage });
}

export function registerSupabaseAuthRoutes(app: Application) {
  app.post("/api/auth/signup", async (req: Request, res: Response) => {
    try {
      const { email, password } = readCredentials(req);
      const fullName = typeof req.body?.name === "string" ? req.body.name.trim().slice(0, 120) : "";
      const result = await supabaseAuthRequest("/signup", { email, password, data: { full_name: fullName || null } }, "signup");
      if (!result.access_token) return res.json({ ok: true, needsEmailConfirmation: true });
      await finishLogin(req, res, getUser(result));
      return res.json({ ok: true, needsEmailConfirmation: false });
    } catch (error) {
      return sendError(res, error, "Não foi possível criar a conta.");
    }
  });

  app.post("/api/auth/login", async (req: Request, res: Response) => {
    try {
      const { email, password } = readCredentials(req);
      const result = await supabaseAuthRequest("/token?grant_type=password", { email, password }, "login");
      await finishLogin(req, res, getUser(result));
      return res.json({ ok: true });
    } catch (error) {
      return sendError(res, error, "Não foi possível entrar.");
    }
  });
}
