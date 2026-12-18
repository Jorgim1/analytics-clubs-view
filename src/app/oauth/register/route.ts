import { ErroInfraMcp } from "@/lib/mcp-token";
import { ErroTetoClientes, registrarCliente } from "@/lib/oauth/clientes";
import { lerCorpoLimitado, tipoDeMidia } from "@/lib/oauth/entrada-http";
import {
  erroOauth,
  jsonOauth,
  metodoNaoPermitido,
  respostaOptions,
  respostaTemporaria,
} from "@/lib/oauth/http";
import { chaveIp, extrairIp } from "@/lib/oauth/ip";
import { consumirLimite } from "@/lib/oauth/limites";
import { limparOportunista } from "@/lib/oauth/limpeza";
import { validarRegistroCliente } from "@/lib/oauth/registro-cliente";
import { montarRespostaRegistro } from "@/lib/oauth/token-endpoint";

/**
 * Registro dinamico de clientes (RFC 7591), anonimo. Anti-abuso: limite por IP
 * (avaliado primeiro), limite global de registros, teto de clientes e
 * expiracao de clientes nunca usados (24 h, na funcao SQL de limpeza).
 */
export const dynamic = "force-dynamic";
export const runtime = "nodejs";

const TAMANHO_MAXIMO = 8192;

export async function POST(req: Request): Promise<Response> {
  try {
    // 1. Limites em serie: o global so e consumido se o IP passou.
    const porIp = await consumirLimite(
      `reg:ip:${chaveIp(extrairIp(req.headers))}`,
      30,
      3600,
    );
    if (!porIp.permitido) {
      console.warn("[oauth] limite de taxa excedido", { chave: "reg:ip" });
      return respostaTemporaria(429, porIp.retryAfterSeg);
    }
    const porTotal = await consumirLimite("reg:global", 190, 3600);
    if (!porTotal.permitido) {
      console.warn("[oauth] limite de taxa excedido", { chave: "reg:global" });
      return respostaTemporaria(429, porTotal.retryAfterSeg);
    }

    // 2. Corpo JSON de ate 8 KB.
    if (tipoDeMidia(req.headers.get("content-type")) !== "application/json") {
      return erroOauth(415, "invalid_client_metadata", "Content-Type deve ser application/json.");
    }
    const lido = await lerCorpoLimitado(req, TAMANHO_MAXIMO);
    if (!lido.ok) {
      return erroOauth(lido.status, "invalid_client_metadata", "Corpo inválido ou grande demais.");
    }
    let corpo: unknown;
    try {
      corpo = JSON.parse(lido.texto);
    } catch {
      return erroOauth(400, "invalid_client_metadata", "O corpo não é um JSON válido.");
    }
    const validado = validarRegistroCliente(corpo);
    if (!validado.ok) {
      return erroOauth(400, validado.error, validado.error_description);
    }

    // 3. Teto de clientes (com purga sincrona), geracao e gravacao so do hash.
    const registrado = await registrarCliente(validado.cliente);
    const resposta = jsonOauth(
      201,
      montarRespostaRegistro(
        validado.cliente,
        registrado.clientId,
        registrado.clientSecret,
        Date.now(),
      ),
    );
    await limparOportunista();
    return resposta;
  } catch (e) {
    if (e instanceof ErroTetoClientes) {
      console.warn("[oauth] teto de clientes atingido");
      return respostaTemporaria(503, 3600);
    }
    if (e instanceof ErroInfraMcp) return respostaTemporaria(503);
    console.error("[oauth] erro interno no registro", {
      erro: e instanceof Error ? e.name : "desconhecido",
    });
    return erroOauth(500, "server_error", "Erro interno do servidor.");
  }
}

export function OPTIONS(): Response {
  return respostaOptions("POST, OPTIONS");
}

const naoPermitido = (): Response => metodoNaoPermitido("POST, OPTIONS");
export const GET = naoPermitido;
export const PUT = naoPermitido;
export const PATCH = naoPermitido;
export const DELETE = naoPermitido;
