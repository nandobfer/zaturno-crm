/**
 * Contrato neutro dos motores de busca na web (ZC-50, Agente Garimpeiro). Nenhum serviço conhece o nome de campo ou de
 * rota do provedor: só os adaptadores (`src/lib/web-search/<motor>/`) falam a API de cada um.
 */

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
    signal?: AbortSignal
}

export interface WebPageContent {
    url: string
    titulo: string
    texto: string
    /** Página que o motor não conseguiu abrir (fora do ar, bloqueio, tempo esgotado). */
    erro?: string
}

/** Falha do motor (sem chave, rede, 4xx/5xx): nunca lança, o chamador decide (turno sem resultado). */
export type WebSearchOutcome<T> = { ok: true; data: T; custoUsd?: number; durationMs: number } | { ok: false; error: string; durationMs: number }

export interface WebSearchEngine {
    search(query: WebSearchQuery): Promise<WebSearchOutcome<WebSearchResult[]>>
    contents(query: WebContentsQuery): Promise<WebSearchOutcome<WebPageContent[]>>
}
