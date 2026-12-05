/**
 * Tipos compartilhados entre cliente e servidor.
 */
export * from "./_core/errors";

/** Usuário autenticado pela sessão da aplicação (identidade vem do Supabase Auth). */
export type User = {
  /** Identificador estável: `supabase:<uuid do Supabase Auth>`. */
  openId: string;
  name: string | null;
  email: string | null;
  loginMethod: string | null;
};
