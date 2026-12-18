import { createHash } from "node:crypto";

/**
 * IP do cliente para limite de taxa. Na Vercel o cabecalho e imposto pela
 * plataforma (nao vem do cliente). O IP nunca e gravado: so um hash dele.
 */

type Cabecalhos = { get(nome: string): string | null };

export function extrairIp(h: Cabecalhos): string {
  const real = (h.get("x-real-ip") ?? "").trim();
  if (real) return real;
  const encadeado = (h.get("x-forwarded-for") ?? "").split(",")[0].trim();
  if (encadeado) return encadeado;
  return "desconhecido";
}

/** Expande um IPv6 para 8 grupos de 16 bits; null se nao for um IPv6 valido. */
function expandirIpv6(ip: string): number[] | null {
  let texto = ip.replace(/^\[|\]$/g, "");
  const zona = texto.indexOf("%");
  if (zona >= 0) texto = texto.slice(0, zona);
  // Cauda IPv4 (::ffff:1.2.3.4) vira dois grupos.
  const m = /^(.*:)(\d{1,3})\.(\d{1,3})\.(\d{1,3})\.(\d{1,3})$/.exec(texto);
  if (m) {
    const [a, b, c, d] = [m[2], m[3], m[4], m[5]].map(Number);
    if ([a, b, c, d].some((n) => n > 255)) return null;
    texto = `${m[1]}${((a << 8) | b).toString(16)}:${((c << 8) | d).toString(16)}`;
  }
  const partes = texto.split("::");
  if (partes.length > 2) return null;
  const separar = (s: string): string[] => (s === "" ? [] : s.split(":"));
  const esquerda = separar(partes[0]);
  const direita = partes.length === 2 ? separar(partes[1]) : [];
  if (partes.length === 1 && esquerda.length !== 8) return null;
  const faltam = 8 - esquerda.length - direita.length;
  if (partes.length === 2 && faltam < 1) return null;
  const grupos = [...esquerda, ...Array<string>(Math.max(faltam, 0)).fill("0"), ...direita];
  if (grupos.length !== 8) return null;
  const numeros: number[] = [];
  for (const g of grupos) {
    if (!/^[0-9a-f]{1,4}$/i.test(g)) return null;
    numeros.push(parseInt(g, 16));
  }
  return numeros;
}

/**
 * Chave de limite de taxa: 32 caracteres hexadecimais do SHA-256. IPv6 e
 * agrupado pelos 64 bits superiores (uma rede /64 conta como um cliente).
 */
export function chaveIp(ip: string): string {
  const limpo = ip.trim().toLowerCase();
  let normalizado = limpo;
  if (limpo.includes(":")) {
    const grupos = expandirIpv6(limpo);
    if (grupos) {
      normalizado = `v6:${grupos
        .slice(0, 4)
        .map((g) => g.toString(16).padStart(4, "0"))
        .join(":")}`;
    }
  }
  return createHash("sha256").update(normalizado, "utf8").digest("hex").slice(0, 32);
}
