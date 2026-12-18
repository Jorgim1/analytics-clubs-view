/**
 * Erros das ferramentas MCP (parte pura). `ErroUsuario` carrega uma mensagem
 * ja amigavel, em portugues, que pode ser devolvida a IA do manager. Os demais
 * nunca expõem detalhe interno: `executar()` os converte em texto fixo.
 */

export class ErroUsuario extends Error {
  constructor(mensagem: string) {
    super(mensagem);
    this.name = "ErroUsuario";
  }
}

export class ErroTimeout extends Error {
  constructor() {
    super("Prazo da consulta esgotado.");
    this.name = "ErroTimeout";
  }
}

export class ErroConsulta extends Error {
  readonly codigo: string;
  constructor(codigo: string) {
    super("Falha na consulta.");
    this.name = "ErroConsulta";
    this.codigo = codigo;
  }
}

export class ErroRespostaGrande extends Error {
  constructor() {
    super("Resposta grande demais.");
    this.name = "ErroRespostaGrande";
  }
}
