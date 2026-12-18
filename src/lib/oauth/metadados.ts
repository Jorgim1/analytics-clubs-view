import { urlsOauth } from "@/lib/oauth/issuer";

/** Documentos de metadados do OAuth do MCP (RFC 9728 e RFC 8414). */

/** Protected Resource Metadata do /api/mcp (as duas variantes devolvem o mesmo corpo). */
export function montarMetadadosRecurso(issuer: string): Record<string, unknown> {
  const u = urlsOauth(issuer);
  return {
    resource: u.recurso,
    authorization_servers: [u.issuer],
    scopes_supported: ["mcp:read"],
    bearer_methods_supported: ["header"],
    resource_name: "Analytics Clubs",
  };
}

/** Authorization Server Metadata. */
export function montarMetadadosServidor(issuer: string): Record<string, unknown> {
  const u = urlsOauth(issuer);
  return {
    issuer: u.issuer,
    authorization_endpoint: u.authorize,
    token_endpoint: u.token,
    registration_endpoint: u.register,
    scopes_supported: ["mcp:read", "offline_access"],
    response_types_supported: ["code"],
    response_modes_supported: ["query"],
    grant_types_supported: ["authorization_code", "refresh_token"],
    token_endpoint_auth_methods_supported: [
      "none",
      "client_secret_post",
      "client_secret_basic",
    ],
    code_challenge_methods_supported: ["S256"],
    authorization_response_iss_parameter_supported: true,
  };
}
