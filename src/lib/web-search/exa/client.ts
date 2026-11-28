import type { WebContentsQuery, WebPageContent, WebSearchEngine, WebSearchQuery, WebSearchResult } from "../types"

/**
 * Motor de busca Exa.ai do CRM sobre o módulo `@nandobfer/integracoes/exa` (ZC-71): o cliente HTTP, a chave da
 * integração "Exa.ai" e a identidade enviada ficam no módulo; aqui só a tradução para o contrato `WebSearchEngine`
 * (vocabulário do CRM). Nunca lança: falha vira `{ ok: false }`.
 */

export { EXA_BASE_URL } from "@nandobfer/integracoes/exa"

/** O módulo lê a integração pela central: ela sobe no primeiro uso. */
async function exa() {
    await import("@/lib/integrations/runtime")
    return import("@nandobfer/integracoes/exa/server")
}

export const exaEngine: WebSearchEngine = {
    async search(query: WebSearchQuery) {
        const { exaSearch } = await exa()
        const out = await exaSearch({ query: query.consulta, numResults: query.quantidade, maxCharacters: query.maxCaracteres, signal: query.signal })
        if (!out.ok) return out
        const data = out.data.map((item): WebSearchResult => ({ titulo: item.title, url: item.url, texto: item.text, ...(item.publishedDate ? { publicadoEm: item.publishedDate } : {}) }))
        return { ok: true, data, custoUsd: out.costUsd, durationMs: out.durationMs }
    },
    async contents(query: WebContentsQuery) {
        const { exaContents } = await exa()
        const out = await exaContents({ urls: query.urls, maxCharacters: query.maxCaracteres, signal: query.signal })
        if (!out.ok) return out
        const data = out.data.map((page): WebPageContent => ({ url: page.url, titulo: page.title, texto: page.text, ...(page.error ? { erro: page.error } : {}) }))
        return { ok: true, data, custoUsd: out.costUsd, durationMs: out.durationMs }
    },
}
