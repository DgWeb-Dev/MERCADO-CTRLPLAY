/**
 * Cabeçalhos para chamar o Supabase a partir do servidor.
 *
 * - Chaves novas (`sb_secret_...`) NÃO são JWT: vão somente no cabeçalho `apikey`.
 * - Chaves legadas (`service_role`, JWT que começa com `eyJ`) também vão em
 *   `Authorization: Bearer`, como antes.
 * A chave nunca deve sair do servidor.
 */
export function supabaseServerHeaders(key: string): Record<string, string> {
  const headers: Record<string, string> = { apikey: key };
  if (key.startsWith("eyJ")) headers.Authorization = `Bearer ${key}`;
  return headers;
}
