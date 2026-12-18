// Hook de resolucao de modulos para rodar os testes do nucleo OAuth com
// `node --test` (sem dependencias): resolve o alias "@/" para "src/" e
// acrescenta ".ts" a imports sem extensao (imports sem extensao, como em src/).
//
// REGRAS PARA OS MODULOS PUROS de src/lib/oauth/ testados diretamente (o Node
// 22 so REMOVE tipos, nao os transforma):
//  - tipos importados somente com `import type { ... }`;
//  - sem `enum`, sem `namespace`/`module`, sem parameter properties em
//    construtores (`constructor(private x: T)`), sem decoradores;
//  - sem assertions `<T>valor` (usar `valor as T`);
//  - imports entre modulos de src/ SEMPRE sem extensao (`@/lib/oauth/pkce` ou
//    `./pkce`): `import "./pkce.ts"` quebra o `next build` (TS5097). Quem
//    acrescenta ".ts" ao rodar os testes e este hook.
// Os modulos puros nao importam `server-only`, `next/*` nem `@/lib/supabase`.
import { existsSync } from "node:fs";
import { dirname, resolve as resolverCaminho } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

const RAIZ_SRC = resolverCaminho(
  dirname(fileURLToPath(import.meta.url)),
  "..",
  "..",
  "src",
);

function comExtensao(caminhoSemExt) {
  for (const candidato of [`${caminhoSemExt}.ts`, `${caminhoSemExt}/index.ts`]) {
    if (existsSync(candidato)) return candidato;
  }
  return null;
}

export async function resolve(specifier, context, nextResolve) {
  if (specifier.startsWith("@/")) {
    const alvo = comExtensao(resolverCaminho(RAIZ_SRC, specifier.slice(2)));
    if (alvo) return nextResolve(pathToFileURL(alvo).href, context);
  } else if (
    (specifier.startsWith("./") || specifier.startsWith("../")) &&
    context.parentURL &&
    !/\.[cm]?[jt]s$/.test(specifier)
  ) {
    const base = resolverCaminho(
      dirname(fileURLToPath(context.parentURL)),
      specifier,
    );
    const alvo = comExtensao(base);
    if (alvo) return nextResolve(pathToFileURL(alvo).href, context);
  }
  return nextResolve(specifier, context);
}
