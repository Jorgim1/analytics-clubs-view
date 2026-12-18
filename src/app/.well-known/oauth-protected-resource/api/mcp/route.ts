import {
  metodoNaoPermitido,
  respostaOptions,
  responderMetadados,
} from "@/lib/oauth/http";
import { montarMetadadosRecurso } from "@/lib/oauth/metadados";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

/** Protected Resource Metadata (RFC 9728), variante com o caminho do recurso (/api/mcp). Pasta estatica, nao catch-all. */
export function GET(req: Request): Response {
  return responderMetadados(req, montarMetadadosRecurso);
}

export function OPTIONS(): Response {
  return respostaOptions("GET, OPTIONS");
}

const naoPermitido = (): Response => metodoNaoPermitido("GET, OPTIONS");
export const POST = naoPermitido;
export const PUT = naoPermitido;
export const PATCH = naoPermitido;
export const DELETE = naoPermitido;