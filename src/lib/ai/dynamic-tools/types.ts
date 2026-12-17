/**
 * Ferramentas sob demanda para agentes (ZC-88; lista fixa com ferramenta-proxy na ZC-91) — tipos públicos do núcleo
 * genérico.
 *
 * Este diretório é PURO e independente de qualquer agente: não importa `features/*`, Mongoose nem o registro de
 * ferramentas do app. Quem adota recebe daqui a busca, o bloco de prompt e o cache de esquemas, e continua dono da
 * política (quem pode usar o quê), da execução pela proxy e da persistência. Guia completo:
 * `aicontext/use-para-ferramentas-dinamicas-de-agentes.md`.
 */

export type DynamicToolRisk = "read" | "write" | "destructive"

/**
 * Uma ferramenta que o agente PODE usar neste turno, sem schema. Contrato: a lista de entradas entregue ao núcleo já
 * vem filtrada pela política (perfil, desligadas, servidores externos liberados). O núcleo nunca vê o que a pessoa não
 * pode usar, então não tem como listar, revelar nem ativar.
 */
export interface DynamicToolEntry {
    /** Nome exato da ferramenta no `ToolSet` do turno. */
    name: string
    /** Título humano curto. */
    title: string
    /** Uma linha sobre o que a ferramenta faz (sem schema, sem exemplo de entrada). É o que a busca devolve. */
    summary: string
    /** Descrição completa: só indexada pela busca (termos depois da primeira frase), nunca devolvida ao modelo. */
    description?: string
    /** Domínio (agrupamento) da ferramenta: `clientes`, `campanhas`, `mcp:<slug>`… */
    domain: string
    /** Rótulo humano do domínio (entra na busca). */
    domainLabel: string
    risk: DynamicToolRisk
}

/** Linha do catálogo compacto do prompt: só domínio, uma linha e a quantidade (nada de nomes de ferramentas). */
export interface DynamicDomain {
    id: string
    label: string
    summary: string
    /** Quantas ferramentas deste domínio a pessoa pode usar. */
    count: number
}

/** Resultado da busca (o núcleo não conhece schema: quem adota acrescenta o esquema de entrada na resposta). */
export interface DynamicSearchHit {
    name: string
    title: string
    summary: string
    risk: DynamicToolRisk
}

