import type { AddressInfo } from "node:net";
import type { Server } from "node:http";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { createApiApp } from "./_core/index";
import { sdk } from "./_core/sdk";
import { COOKIE_NAME } from "../shared/const";

const SUPABASE_URL = "https://fake-project.supabase.co";
// Valores FICTÍCIOS, usados só para provar que nada disso vaza nas respostas.
const SECRET_KEY = "sb_secret_FAKEFAKEFAKEFAKEFAKE_00000000";
const SESSION_SECRET = "fake-session-secret-fake-session-secret-0123456789";
const PICKUP_SECRET = "fake-pickup-secret-fake-pickup-secret-0123456789";
const SECRETS = [SECRET_KEY, SESSION_SECRET, PICKUP_SECRET];

const realFetch = globalThis.fetch;
let server: Server;
let base: string;
let supabaseCalls: { url: string; headers: Record<string, string>; body: unknown }[] = [];
let supabaseReply: { status: number; body: unknown } = { status: 200, body: {} };

function setEnv(overrides: Record<string, string> = {}) {
  vi.stubEnv("NODE_ENV", "test");
  vi.stubEnv("SUPABASE_URL", SUPABASE_URL);
  vi.stubEnv("SUPABASE_SERVICE_ROLE_KEY", SECRET_KEY);
  vi.stubEnv("APP_SESSION_SECRET", SESSION_SECRET);
  vi.stubEnv("PICKUP_TOKEN_SECRET", PICKUP_SECRET);
  for (const [k, v] of Object.entries(overrides)) vi.stubEnv(k, v);
}

async function post(path: string, body: unknown, headers: Record<string, string> = {}) {
  const res = await realFetch(`${base}${path}`, {
    method: "POST",
    headers: { "content-type": "application/json", ...headers },
    body: typeof body === "string" ? body : JSON.stringify(body),
  });
  const text = await res.text();
  return { res, text, json: JSON.parse(text) as Record<string, unknown> };
}

function expectNoSecrets(text: string) {
  for (const secret of SECRETS) expect(text).not.toContain(secret);
}

beforeEach(async () => {
  setEnv();
  supabaseCalls = [];
  supabaseReply = { status: 200, body: {} };
  vi.stubGlobal("fetch", async (input: RequestInfo | URL, init?: RequestInit) => {
    const url = String(input instanceof Request ? input.url : input);
    if (!url.startsWith(SUPABASE_URL)) return realFetch(input as RequestInfo, init);
    supabaseCalls.push({ url, headers: { ...(init?.headers as Record<string, string>) }, body: init?.body ? JSON.parse(String(init.body)) : null });
    return new Response(JSON.stringify(supabaseReply.body), { status: supabaseReply.status, headers: { "content-type": "application/json" } });
  });
  server = createApiApp().listen(0);
  base = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
});

afterEach(async () => {
  await new Promise(resolve => server.close(resolve));
  vi.unstubAllGlobals();
  vi.unstubAllEnvs();
});

describe("/api/health", () => {
  it("responde 200 e informa que a configuração está pronta, sem expor valores", async () => {
    const res = await realFetch(`${base}/api/health`);
    const text = await res.text();
    expect(res.status).toBe(200);
    expect(JSON.parse(text)).toEqual({ status: "ok", ready: true, missing: [] });
    expectNoSecrets(text);
  });

  it("lista apenas NOMES das variáveis ausentes ou vazias", async () => {
    setEnv({ SUPABASE_SERVICE_ROLE_KEY: "", APP_SESSION_SECRET: "   " });
    const res = await realFetch(`${base}/api/health`);
    const body = await res.json() as { ready: boolean; missing: string[] };
    expect(res.status).toBe(200);
    expect(body.ready).toBe(false);
    expect(body.missing).toEqual(["SUPABASE_SERVICE_ROLE_KEY", "APP_SESSION_SECRET"]);
  });

  it("marca como não pronto quando SUPABASE_URL não é uma URL válida", async () => {
    setEnv({ SUPABASE_URL: "isto-nao-e-url" });
    const body = await (await realFetch(`${base}/api/health`)).json() as { ready: boolean };
    expect(body.ready).toBe(false);
  });
});

describe("POST /api/auth/signup", () => {
  it("rejeita dados inválidos com 400 e não chama o Supabase", async () => {
    const bad = await post("/api/auth/signup", { email: "nao-e-email", password: "123456" });
    expect(bad.res.status).toBe(400);
    expect(bad.json).toMatchObject({ ok: false, code: "invalid_input" });
    const short = await post("/api/auth/signup", { email: "a@b.com", password: "123" });
    expect(short.res.status).toBe(400);
    expect(supabaseCalls).toHaveLength(0);
  });

  it("devolve 400 JSON controlado para corpo JSON malformado", async () => {
    const r = await post("/api/auth/signup", "{isto não é json");
    expect(r.res.status).toBe(400);
    expect(r.json.ok).toBe(false);
  });

  it("mapeia 'conta já existe' do Supabase para 409", async () => {
    supabaseReply = { status: 422, body: { error_code: "user_already_exists", msg: "User already registered" } };
    const r = await post("/api/auth/signup", { email: "a@b.com", password: "senha-boa-123" });
    expect(r.res.status).toBe(409);
    expect(r.json).toMatchObject({ ok: false, code: "user_exists" });
  });

  it("trata chave recusada pelo Supabase como erro de configuração (503), sem vazar a chave", async () => {
    supabaseReply = { status: 401, body: { message: "Invalid API key" } };
    const r = await post("/api/auth/signup", { email: "a@b.com", password: "senha-boa-123" });
    expect(r.res.status).toBe(503);
    expect(r.json).toMatchObject({ ok: false, code: "auth_not_configured" });
    expectNoSecrets(r.text);
  });

  it("indica confirmação de e-mail quando o Supabase não devolve sessão", async () => {
    supabaseReply = { status: 200, body: { id: "11111111-1111-1111-1111-111111111111", email: "a@b.com" } };
    const r = await post("/api/auth/signup", { email: "a@b.com", password: "senha-boa-123", name: "Ana" });
    expect(r.res.status).toBe(200);
    expect(r.json).toEqual({ ok: true, needsEmailConfirmation: true });
    expect(r.res.headers.get("set-cookie")).toBeNull();
    expect(supabaseCalls[0].url).toBe(`${SUPABASE_URL}/auth/v1/signup`);
  });

  it("cria o cookie de sessão quando o Supabase já devolve a sessão", async () => {
    supabaseReply = { status: 200, body: { access_token: "jwt", user: { id: "22222222-2222-2222-2222-222222222222", email: "a@b.com", user_metadata: { full_name: "Ana" } } } };
    const r = await post("/api/auth/signup", { email: "a@b.com", password: "senha-boa-123" });
    expect(r.json).toEqual({ ok: true, needsEmailConfirmation: false });
    const cookie = r.res.headers.get("set-cookie") ?? "";
    expect(cookie).toContain(`${COOKIE_NAME}=`);
    expect(cookie).toMatch(/HttpOnly/i);
    expect(cookie).toMatch(/SameSite=Lax/i);
    expect(cookie).toMatch(/Path=\//);
    expectNoSecrets(r.text + cookie);
  });
});

describe("POST /api/auth/login", () => {
  it("rejeita dados inválidos com 400", async () => {
    const r = await post("/api/auth/login", { email: "", password: "" });
    expect(r.res.status).toBe(400);
    expect(r.json).toMatchObject({ ok: false, code: "invalid_input" });
  });

  it("devolve 401 para credenciais inválidas", async () => {
    supabaseReply = { status: 400, body: { error_code: "invalid_credentials", msg: "Invalid login credentials" } };
    const r = await post("/api/auth/login", { email: "a@b.com", password: "errada123" });
    expect(r.res.status).toBe(401);
    expect(r.json).toMatchObject({ ok: false, code: "invalid_credentials" });
    expect(r.res.headers.get("set-cookie")).toBeNull();
  });

  it("devolve 403 quando o e-mail não foi confirmado", async () => {
    supabaseReply = { status: 400, body: { error_code: "email_not_confirmed", msg: "Email not confirmed" } };
    const r = await post("/api/auth/login", { email: "a@b.com", password: "senha-boa-123" });
    expect(r.res.status).toBe(403);
    expect(r.json).toMatchObject({ code: "email_not_confirmed" });
  });

  it("não vaza segredo quando o Supabase falha com 500", async () => {
    supabaseReply = { status: 500, body: { msg: `erro interno ${SECRET_KEY}` } };
    const r = await post("/api/auth/login", { email: "a@b.com", password: "senha-boa-123" });
    expect(r.res.status).toBe(502);
    expectNoSecrets(r.text);
  });

  it("cria sessão válida: o cookie emitido é aceito por authenticateRequest", async () => {
    supabaseReply = { status: 200, body: { access_token: "jwt", user: { id: "33333333-3333-3333-3333-333333333333", email: "ana@b.com" } } };
    const r = await post("/api/auth/login", { email: "ana@b.com", password: "senha-boa-123" });
    expect(r.json).toEqual({ ok: true });
    const cookie = (r.res.headers.get("set-cookie") ?? "").split(";")[0];
    const user = await sdk.authenticateRequest({ headers: { cookie } } as never);
    expect(user).toMatchObject({ openId: "supabase:33333333-3333-3333-3333-333333333333", email: "ana@b.com", name: "ana" });
  });

  it("marca o cookie como Secure em produção/HTTPS", async () => {
    supabaseReply = { status: 200, body: { access_token: "jwt", user: { id: "44444444-4444-4444-4444-444444444444", email: "a@b.com" } } };
    const viaProxy = await post("/api/auth/login", { email: "a@b.com", password: "senha-boa-123" }, { "x-forwarded-proto": "https" });
    expect(viaProxy.res.headers.get("set-cookie")).toMatch(/Secure/i);
    vi.stubEnv("NODE_ENV", "production");
    const prod = await post("/api/auth/login", { email: "a@b.com", password: "senha-boa-123" });
    expect(prod.res.headers.get("set-cookie")).toMatch(/Secure/i);
  });
});

describe("cabeçalhos enviados ao Supabase", () => {
  beforeEach(() => {
    supabaseReply = { status: 200, body: { access_token: "jwt", user: { id: "55555555-5555-5555-5555-555555555555", email: "a@b.com" } } };
  });

  it("chave nova sb_secret_ vai somente em apikey (nunca como Bearer)", async () => {
    await post("/api/auth/login", { email: "a@b.com", password: "senha-boa-123" });
    expect(supabaseCalls[0].headers.apikey).toBe(SECRET_KEY);
    expect(supabaseCalls[0].headers.Authorization).toBeUndefined();
    expect(supabaseCalls[0].url).toBe(`${SUPABASE_URL}/auth/v1/token?grant_type=password`);
  });

  it("chave legada (JWT service_role) também vai em Authorization", async () => {
    const legacy = "eyJhbGciOiJIUzI1NiJ9.fake.fake";
    setEnv({ SUPABASE_SERVICE_ROLE_KEY: legacy });
    await post("/api/auth/login", { email: "a@b.com", password: "senha-boa-123" });
    expect(supabaseCalls[0].headers.apikey).toBe(legacy);
    expect(supabaseCalls[0].headers.Authorization).toBe(`Bearer ${legacy}`);
  });
});

describe("variáveis de ambiente ausentes", () => {
  for (const name of ["SUPABASE_URL", "SUPABASE_SERVICE_ROLE_KEY", "APP_SESSION_SECRET"]) {
    it(`responde 503 controlado quando ${name} está ausente`, async () => {
      setEnv({ [name]: "" });
      for (const route of ["/api/auth/signup", "/api/auth/login"]) {
        const r = await post(route, { email: "a@b.com", password: "senha-boa-123" });
        expect(r.res.status).toBe(503);
        expect(r.json).toMatchObject({ ok: false, code: "auth_not_configured" });
        expectNoSecrets(r.text);
      }
      expect(supabaseCalls).toHaveLength(0);
    });
  }
});

describe("sessão", () => {
  it("rejeita token adulterado, vazio ou assinado com outro segredo", async () => {
    const token = await sdk.createSessionToken("supabase:abc", { name: "Ana" });
    expect(await sdk.verifySession(token)).toMatchObject({ openId: "supabase:abc" });
    expect(await sdk.verifySession(`${token}x`)).toBeNull();
    expect(await sdk.verifySession("")).toBeNull();
    vi.stubEnv("APP_SESSION_SECRET", "outro-segredo-completamente-diferente-123456");
    expect(await sdk.verifySession(token)).toBeNull();
  });

  it("funciona sem nenhuma variável de plataforma externa (somente Vercel + Supabase)", async () => {
    const token = await sdk.createSessionToken("supabase:abc", { name: "Ana" });
    expect(await sdk.verifySession(token)).not.toBeNull();
  });
});
