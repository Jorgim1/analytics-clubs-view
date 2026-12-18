import {
  metodoNaoPermitido,
  respostaOptions,
  responderMetadados,
} from "@/lib/oauth/http";
import { montarMetadadosServidor } from "@/lib/oauth/metadados";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

/** Authorization Server Metadata (RFC 8414). O issuer nao tem caminho: so a variante da raiz. */
export function GET(req: Request): Response {
  return responderMetadados(req, montarMetadadosServidor);
}

export function OPTIONS(): Response {
  return respostaOptions("GET, OPTIONS");
}

const naoPermitido = (): Response => metodoNaoPermitido("GET, OPTIONS");
export const POST = naoPermitido;
export const PUT = naoPermitido;
export const PATCH = naoPermitido;
export const DELETE = naoPermitido;