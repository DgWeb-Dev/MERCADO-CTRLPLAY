// Variáveis lidas em tempo de uso (nunca serializadas para o navegador).
// Fornecidas pela Vercel (Settings > Environment Variables) ou, em desenvolvimento
// local, pelos arquivos .env.public.local e .env.secrets.local.
export const ENV = {
  get cookieSecret() { return (process.env.APP_SESSION_SECRET ?? "").trim(); },
  get isProduction() { return process.env.NODE_ENV === "production"; },
  get supabaseUrl() { return (process.env.SUPABASE_URL ?? "").trim(); },
  get supabaseServiceRoleKey() { return (process.env.SUPABASE_SERVICE_ROLE_KEY ?? "").trim(); },
  get pickupTokenSecret() { return (process.env.PICKUP_TOKEN_SECRET ?? "").trim(); },
};

export type MissingEnv = "SUPABASE_URL" | "SUPABASE_SERVICE_ROLE_KEY" | "APP_SESSION_SECRET" | "PICKUP_TOKEN_SECRET";

/** Nomes (nunca valores) das variáveis obrigatórias que estão ausentes ou vazias. */
export function missingEnv(): MissingEnv[] {
  const missing: MissingEnv[] = [];
  if (!ENV.supabaseUrl) missing.push("SUPABASE_URL");
  if (!ENV.supabaseServiceRoleKey) missing.push("SUPABASE_SERVICE_ROLE_KEY");
  if (!ENV.cookieSecret) missing.push("APP_SESSION_SECRET");
  if (!ENV.pickupTokenSecret) missing.push("PICKUP_TOKEN_SECRET");
  return missing;
}

/** Valida somente o formato da URL do Supabase, sem expor o valor. */
export function supabaseUrlIsValid(): boolean {
  try {
    const url = new URL(ENV.supabaseUrl);
    return url.protocol === "https:" || url.hostname === "localhost" || url.hostname === "127.0.0.1";
  } catch {
    return false;
  }
}
