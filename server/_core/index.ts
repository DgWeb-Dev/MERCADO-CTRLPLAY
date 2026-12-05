import dotenv from "dotenv";
import express, { type Application, type NextFunction, type Request, type Response } from "express";
import { createServer } from "http";
import { createExpressMiddleware } from "@trpc/server/adapters/express";
import { registerSupabaseAuthRoutes } from "../supabaseAuth";
import { appRouter } from "../routers";
import { createContext } from "./context";
import { missingEnv, supabaseUrlIsValid } from "./env";
import { serveStatic, setupVite } from "./vite";

// Desenvolvimento local: carrega os arquivos de ambiente. Na Vercel eles não
// existem e as variáveis vêm do painel (dotenv nunca sobrescreve o que já existe).
for (const file of [".env.public.local", ".env.secrets.local", ".env"]) {
  dotenv.config({ path: file, quiet: true });
}

export function createApiApp(): Application {
  const app = express();
  app.disable("x-powered-by");
  app.use(express.json({ limit: "1mb" }));
  app.use(express.urlencoded({ limit: "1mb", extended: true }));

  // Saúde: só nomes de variáveis ausentes, nunca valores.
  app.get("/api/health", (_req: Request, res: Response) => {
    const missing = missingEnv();
    const ready = missing.length === 0 && supabaseUrlIsValid();
    res.set("Cache-Control", "no-store").json({ status: "ok", ready, missing });
  });

  registerSupabaseAuthRoutes(app);
  app.use("/api/trpc", createExpressMiddleware({ router: appRouter, createContext }));

  // JSON malformado e erros inesperados sempre respondem JSON controlado.
  app.use((error: unknown, _req: Request, res: Response, _next: NextFunction) => {
    const status = (error as { status?: number; statusCode?: number })?.status ?? (error as { statusCode?: number })?.statusCode ?? 500;
    const safeStatus = status >= 400 && status < 600 ? status : 500;
    if (safeStatus >= 500) console.error("[Server] Erro não tratado:", error instanceof Error ? error.message : "erro");
    res.status(safeStatus).json({ ok: false, code: safeStatus === 400 ? "bad_request" : "internal_error", error: safeStatus === 400 ? "Requisição inválida." : "Erro interno do servidor." });
  });
  return app;
}

export async function createApp(): Promise<Application> {
  const app = createApiApp();
  if (process.env.NODE_ENV === "development") {
    await setupVite(app, createServer(app));
  } else if (process.env.VERCEL !== "1") {
    serveStatic(app);
  }
  return app;
}

async function startServer() {
  const app = await createApp();
  const server = createServer(app);
  const port = Number(process.env.PORT || "3000");
  if (!Number.isInteger(port) || port < 1 || port > 65535) throw new Error("Invalid PORT");
  server.on("error", error => { console.error("Server failed:", error.message); process.exit(1); });
  server.listen(port, "0.0.0.0", () => console.log(`Server listening on port ${port}`));
}

const apiApp = createApiApp();
export default apiApp;

if (process.env.VERCEL !== "1" && !process.env.VITEST) {
  startServer().catch(error => { console.error(error); process.exit(1); });
}
