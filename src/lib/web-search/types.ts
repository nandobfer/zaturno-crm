/**
 * Contrato neutro dos motores de busca na web (ZC-50, Agente Garimpeiro). Nenhum serviço conhece o nome de campo ou de
 * rota do provedor: só os adaptadores (`src/lib/web-search/<motor>/`) falam a API de cada um.
 */

import type { AiModelChoice } from "@/lib/ai/fallback"

export interface WebSearchResult {
    titulo: string
    url: string
    /** Trecho do conteúdo da página (texto limpo, já cortado no tamanho pedido). */
    texto: string
    publicadoEm?: string
}

export interface WebSearchQuery {
    consulta: string
    quantidade: number
    /** Teto de caracteres de texto por resultado. */
    maxCaracteres?: number
    signal?: AbortSignal
}

export interface WebContentsQuery {
    urls: string[]
    maxCaracteres?: number
    /**
     * O texto precisa ser o da página, nunca escrito por um modelo (ZC-85): ex.: a confirmação do WhatsApp, que libera o
     * cadastro. Motores que só têm a transcrição do modelo leem essas páginas de outro jeito (leitura direta).
     */
    literal?: boolean
    signal?: AbortSignal
}

export interface WebPageContent {
    url: string
    titulo: string
    texto: string
    /** Página que o motor não conseguiu abrir (fora do ar, bloqueio, tempo esgotado). */
    erro?: string
    /** O texto foi escrito pelo modelo a partir da leitura comprovada pelo provedor (não é o literal da página). */
    transcrito?: boolean
}

/**
 * Tipo da falha (ZC-85): `indisponivel` = o motor não pode atender nesta tentativa de modelo (sem configuração, limite
 * de uso, Nativo sem ferramenta ou recusado) e é pulado até a próxima troca de modelo; `erro` = falha passageira (rede,
 * 5xx), que vale só para aquela chamada.
 */
export type WebSearchFailureKind = "indisponivel" | "erro"

/** Falha do motor (sem chave, rede, 4xx/5xx): nunca lança, o chamador decide (próximo motor ou turno sem resultado). */
export type WebSearchOutcome<T> =
    | { ok: true; data: T; custoUsd?: number; durationMs: number; motor?: string }
    | { ok: false; error: string; durationMs: number; tipo?: WebSearchFailureKind }

export interface WebSearchEngine {
    search(query: WebSearchQuery): Promise<WebSearchOutcome<WebSearchResult[]>>
    contents(query: WebContentsQuery): Promise<WebSearchOutcome<WebPageContent[]>>
}

/**
 * Contexto da execução para os motores que dependem dela (ZC-85, motor Nativo): a empresa (consumo e usuário final da
 * IA), o modelo da tentativa EM ANDAMENTO (lido na hora de cada busca, nunca fixado na montagem) e o aviso dos tokens.
 */
export interface WebSearchContext {
    companyId: string
    /** Provedor, modelo e variante da tentativa em andamento; `null` antes da primeira tentativa. */
    modelo: () => AiModelChoice | null
    /** Uso de IA em que o consumo das chamadas do motor é gravado (ex.: `garimpeiro`). */
    feature: string
    onUsage?: (usage: { inputTokens: number; outputTokens: number }) => void
}
