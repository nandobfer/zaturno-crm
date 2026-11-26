import { z } from "zod"
import { debugFetch, integrationDebug } from "@/lib/integrations/debug"
import { getIntegrationConfig } from "@/lib/integrations/config"
import type { WebContentsQuery, WebPageContent, WebSearchEngine, WebSearchOutcome, WebSearchQuery, WebSearchResult } from "../types"

/**
 * Adaptador do Exa.ai (`https://api.exa.ai`). ÚNICO lugar com os nomes da API do Exa: `fetch` direto, sem SDK, com a
 * chave da integração "Exa.ai" no cabeçalho `x-api-key`. Nunca lança: falha vira `{ ok: false }`.
 */

export const EXA_BASE_URL = "https://api.exa.ai"
const TIMEOUT_MS = 30_000
const DEFAULT_MAX_CHARS = 4000

const costSchema = z.object({ total: z.number().optional() }).partial().optional()
const resultSchema = z.object({
    title: z.string().nullish(),
    url: z.string(),
    text: z.string().nullish(),
    publishedDate: z.string().nullish(),
})
const searchSchema = z.object({ results: z.array(resultSchema).default([]), costDollars: costSchema })
const contentsSchema = z.object({
    results: z.array(resultSchema).default([]),
    statuses: z.array(z.object({ id: z.string(), status: z.string(), error: z.object({ tag: z.string().optional() }).partial().nullish() })).optional(),
    costDollars: costSchema,
})

const dbg = () => integrationDebug("exa")

async function post<T>(path: string, body: unknown, schema: z.ZodType<T>, signal?: AbortSignal): Promise<WebSearchOutcome<T>> {
    const startedAt = Date.now()
    const { apiKey } = await getIntegrationConfig("exa")
    if (!apiKey) return { ok: false, error: "Chave do Exa.ai não configurada", durationMs: 0 }
    try {
        const response = await debugFetch(dbg(), `Exa ${path}`, `${EXA_BASE_URL}${path}`, {
            method: "POST",
            headers: { "Content-Type": "application/json", "x-api-key": apiKey },
            body: JSON.stringify(body),
            cache: "no-store",
            signal: signal ? AbortSignal.any([signal, AbortSignal.timeout(TIMEOUT_MS)]) : AbortSignal.timeout(TIMEOUT_MS),
        })
        if (!response.ok) return { ok: false, error: `O Exa.ai respondeu HTTP ${response.status}`, durationMs: Date.now() - startedAt }
        const parsed = schema.safeParse(await response.json().catch(() => null))
        if (!parsed.success) return { ok: false, error: "Resposta do Exa.ai fora do formato esperado", durationMs: Date.now() - startedAt }
        return { ok: true, data: parsed.data, durationMs: Date.now() - startedAt }
    } catch (error) {
        const timeout = error instanceof Error && (error.name === "TimeoutError" || error.name === "AbortError")
        return { ok: false, error: timeout ? "O Exa.ai não respondeu a tempo" : "Não foi possível falar com o Exa.ai", durationMs: Date.now() - startedAt }
    }
}

const toResult = (item: z.infer<typeof resultSchema>): WebSearchResult => ({
    titulo: item.title?.trim() || item.url,
    url: item.url,
    texto: item.text?.trim() ?? "",
    ...(item.publishedDate ? { publicadoEm: item.publishedDate } : {}),
})

export const exaEngine: WebSearchEngine = {
    async search(query: WebSearchQuery) {
        const out = await post(
            "/search",
            { query: query.consulta, numResults: query.quantidade, type: "auto", contents: { text: { maxCharacters: query.maxCaracteres ?? DEFAULT_MAX_CHARS } } },
            searchSchema,
            query.signal,
        )
        if (!out.ok) return out
        return { ok: true, data: out.data.results.map(toResult), custoUsd: out.data.costDollars?.total, durationMs: out.durationMs }
    },
    async contents(query: WebContentsQuery) {
        const out = await post("/contents", { urls: query.urls, text: { maxCharacters: query.maxCaracteres ?? DEFAULT_MAX_CHARS } }, contentsSchema, query.signal)
        if (!out.ok) return out
        const byUrl = new Map(out.data.results.map((item) => [item.url, item]))
        const failed = new Map((out.data.statuses ?? []).filter((s) => s.status !== "success").map((s) => [s.id, s.error?.tag ?? s.status]))
        const pages: WebPageContent[] = query.urls.map((url) => {
            const item = byUrl.get(url)
            if (item) return { url, titulo: item.title?.trim() || url, texto: item.text?.trim() ?? "" }
            return { url, titulo: url, texto: "", erro: failed.get(url) ?? "Página não lida" }
        })
        return { ok: true, data: pages, custoUsd: out.data.costDollars?.total, durationMs: out.durationMs }
    },
}
