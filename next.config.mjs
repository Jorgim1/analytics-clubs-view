/** @type {import('next').NextConfig} */

// Cabecalhos da pagina de consentimento OAuth e do envio do formulario:
// anti-clickjacking (X-Frame-Options + frame-ancestors), sem cache e sem
// Referrer. Nao se define `form-action` (o Chrome o aplica tambem ao destino de
// redirects de POST, que vai para chatgpt.com, claude.ai ou loopback) nem
// `default-src` (quebraria os scripts inline do Next).
const cabecalhosAutorizacao = [
  { key: "Cache-Control", value: "no-store" },
  { key: "X-Frame-Options", value: "DENY" },
  {
    key: "Content-Security-Policy",
    value: "frame-ancestors 'none'; base-uri 'none'; object-src 'none'",
  },
  { key: "Referrer-Policy", value: "no-referrer" },
  { key: "X-Content-Type-Options", value: "nosniff" },
];

const nextConfig = {
  reactStrictMode: true,
  async headers() {
    return [
      { source: "/oauth/authorize", headers: cabecalhosAutorizacao },
      { source: "/oauth/authorize/:path*", headers: cabecalhosAutorizacao },
    ];
  },
};

export default nextConfig;
