// Entrada da função na Vercel. O bundle é gerado pelo esbuild em `pnpm build`.
// Se o servidor não iniciar, responde JSON com o motivo (sem segredos) em vez de
// um erro genérico da plataforma, para facilitar o diagnóstico.
let appPromise: Promise<any> | undefined;

export default async function handler(req: any, res: any) {
  try {
    // @ts-ignore - dist/index.js não tem arquivo de tipos
    appPromise ??= import("../dist/index.js");
    const mod = await appPromise;
    return mod.default(req, res);
  } catch (error) {
    appPromise = undefined;
    const e = error as { code?: string; name?: string; message?: string };
    console.error("[Boot] Falha ao iniciar o servidor:", e?.code ?? e?.name, e?.message);
    res.statusCode = 500;
    res.setHeader("content-type", "application/json; charset=utf-8");
    res.end(JSON.stringify({
      ok: false,
      code: "function_boot_failed",
      error: "Falha ao iniciar o servidor.",
      detail: `${e?.code ?? e?.name ?? "erro"}: ${String(e?.message ?? "").slice(0, 300)}`,
    }));
  }
}
