import { existsSync } from "node:fs";
import path from "node:path";
import { pathToFileURL } from "node:url";
import type { AddressInfo } from "node:net";
import { describe, expect, it, vi } from "vitest";

const bundle = path.resolve(import.meta.dirname, "../dist/index.js");

// Roda depois de `pnpm build`. Prova que o bundle que a Vercel importa
// (api/index.ts -> dist/index.js) inicia e responde, sem depender de servidor próprio.
describe.skipIf(!existsSync(bundle))("bundle compilado (dist/index.js)", () => {
  it("exporta o app Express e responde /api/health e rotas de auth", async () => {
    vi.stubEnv("VERCEL", "1");
    const mod = await import(pathToFileURL(bundle).href) as { default: { listen: (port: number) => import("node:http").Server } };
    const server = mod.default.listen(0);
    try {
      const base = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
      const health = await fetch(`${base}/api/health`);
      expect(health.status).toBe(200);
      expect(await health.json()).toMatchObject({ status: "ok" });
      const signup = await fetch(`${base}/api/auth/signup`, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ email: "x", password: "1" }) });
      expect(signup.status).toBe(400);
      expect((signup.headers.get("content-type") ?? "")).toContain("json");
    } finally {
      await new Promise(resolve => server.close(resolve));
      vi.unstubAllEnvs();
    }
  });
});
