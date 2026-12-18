import { resolverTokenClubeBruto } from "@/lib/mcp-token";
import { validarPedidoAutorizacao } from "@/lib/oauth/autorizacao";
import { STATE_MAXIMO } from "@/lib/oauth/autorizacao-core";
import { vinculoDoCliente } from "@/lib/oauth/clientes";
import { criarCodigo } from "@/lib/oauth/codigos";
import { decidirConsentimento } from "@/lib/oauth/consentimento";
import { verificarCsrfDoPedido } from "@/lib/oauth/csrf-servidor";
import {
  lerCorpoLimitado,
  origemFormularioPermitida,
  rejeitarRepetidos,
  tipoDeMidia,
} from "@/lib/oauth/entrada-http";
import { issuerDaRequisicao } from "@/lib/oauth/http";
import { chaveIp, extrairIp } from "@/lib/oauth/ip";
import { consumirLimite } from "@/lib/oauth/limites";

/**
 * Envio do formulario de consentimento (POST). A variante (com ou sem token)
 * vem do vinculo do cliente cadastrado, nunca do formulario. O token do clube
 * colado (so nos clientes sem clube) trafega aqui, por POST: nunca e logado,
 * nunca vai para URL nem para o HTML de resposta. Sem CORS (so o proprio formulario da pagina pode enviar).
 * Todo log leva so o codigo do erro ou texto fixo.
 */
export const dynamic = "force-dynamic";
export const runtime = "nodejs";

/**
 * Limite do corpo do formulario. O `state` (ate STATE_MAXIMO caracteres) vai
 * percent-encoded; no pior caso (caracteres nao ASCII, 3 bytes UTF-8 em 9
 * caracteres) ocupa STATE_MAXIMO * 9. Mais 4 KB para os demais campos
 * (redirect_uri de ate 512, challenge, csrf, token, scope, resource).
 * Com state ASCII o corpo real fica em torno de 16 KB no maximo.
 */
const TAMANHO_MAXIMO = STATE_MAXIMO * 9 + 4096;

const CABECALHOS_BASE = {
  "Cache-Control": "no-store",
  "Referrer-Policy": "no-referrer",
  "X-Content-Type-Options": "nosniff",
} as const;

function texto(status: number, corpo: string): Response {
  return new Response(corpo, {
    status,
    headers: {
      "Content-Type": "text/plain; charset=utf-8",
      ...CABECALHOS_BASE,
    },
  });
}

/** HTML minimo e fixo: nunca ecoa parametros. */
function solicitacaoInvalida(): Response {
  const html =
    '<!doctype html><html lang="pt-BR"><head><meta charset="utf-8">' +
    '<meta name="robots" content="noindex"><title>Solicitação inválida</title></head>' +
    "<body><h1>Solicitação inválida</h1>" +
    "<p>Não foi possível processar esta solicitação de autorização. Volte ao aplicativo e tente novamente.</p>" +
    "</body></html>";
  return new Response(html, {
    status: 400,
    headers: {
      "Content-Type": "text/html; charset=utf-8",
      ...CABECALHOS_BASE,
    },
  });
}

function redirecionar(url: string): Response {
  return new Response(null, {
    status: 303,
    headers: { Location: url, ...CABECALHOS_BASE },
  });
}

export async function POST(req: Request): Promise<Response> {
  try {
    // Passo 1: origem do formulario (nao usa origemPermitida: sob
    // Referrer-Policy: no-referrer o navegador manda `Origin: null`).
    if (!origemFormularioPermitida(req.headers)) {
      console.warn("[oauth] envio de consentimento com origem recusada");
      return texto(403, "Origem não permitida.");
    }
    if (
      tipoDeMidia(req.headers.get("content-type")) !==
      "application/x-www-form-urlencoded"
    ) {
      return texto(415, "Content-Type deve ser application/x-www-form-urlencoded.");
    }
    const lido = await lerCorpoLimitado(req, TAMANHO_MAXIMO);
    if (!lido.ok) {
      return texto(lido.status, "Corpo inválido ou grande demais.");
    }
    const campos = new URLSearchParams(lido.texto);
    if (rejeitarRepetidos(campos)) return solicitacaoInvalida();

    const issuer = issuerDaRequisicao(req.headers);
    if (!issuer) {
      console.error("[oauth] issuer indeterminado");
      return texto(500, "Erro interno do servidor.");
    }

    const chave = chaveIp(extrairIp(req.headers));
    const saida = await decidirConsentimento(campos, issuer, {
      avaliar: (params) => validarPedidoAutorizacao(params, issuer),
      verificarCsrf: verificarCsrfDoPedido,
      limitar: async () => {
        const r = await consumirLimite(`aut:ip:${chave}`, 20, 600);
        if (!r.permitido) {
          console.warn("[oauth] limite de taxa excedido", { chave: "aut:ip" });
        }
        return { permitido: r.permitido };
      },
      resolverToken: async (token) => {
        const r = await resolverTokenClubeBruto(token);
        // O token do clube sempre traz o hash (so o grant de cliente do clube o omite).
        return r && r.tokenHash
          ? { equipeId: r.ctx.equipeId, tokenHash: r.tokenHash }
          : null;
      },
      vinculoDoCliente,
      limitarCliente: async (clientId) => {
        const r = await consumirLimite(`aut:cli:${clientId}`, 30, 600);
        if (!r.permitido) {
          console.warn("[oauth] limite de taxa excedido", { chave: "aut:cli" });
        }
        return { permitido: r.permitido };
      },
      criarCodigo: (a) => criarCodigo({ ...a, issuer }),
    });

    return saida.tipo === "invalida"
      ? solicitacaoInvalida()
      : redirecionar(saida.url);
  } catch (e) {
    // Falha do banco ao ler o cliente (inclui migration 0006 ausente).
    console.error("[oauth] erro no envio do consentimento", {
      erro: e instanceof Error ? e.name : "desconhecido",
    });
    return texto(503, "Serviço indisponível. Tente novamente em instantes.");
  }
}

const naoPermitido = (): Response =>
  new Response("Método não permitido.", {
    status: 405,
    headers: {
      Allow: "POST",
      "Content-Type": "text/plain; charset=utf-8",
      ...CABECALHOS_BASE,
    },
  });
export const GET = naoPermitido;
export const PUT = naoPermitido;
export const PATCH = naoPermitido;
export const DELETE = naoPermitido;
