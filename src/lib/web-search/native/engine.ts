import type { Tool } from "ai"
import { z } from "zod"
import { generateAi, type AiGenerateResult } from "@/lib/ai/generate"
import type { AiModelChoice } from "@/lib/ai/fallback"
import { readPagesDirect } from "../direct/reader"
import type { WebContentsQuery, WebPageContent, WebSearchContext, WebSearchEngine, WebSearchOutcome, WebSearchQuery, WebSearchResult } from "../types"

/**
 * Motor "Nativo" (ZC-85): a busca é a ferramenta nativa do provedor do modelo da tentativa EM ANDAMENTO do turno
 * (`ctx.modelo()`, lido na hora: o fallback de modelo pode trocar o provedor no meio). Cada busca é uma chamada curta e
 * separada ao mesmo provedor/modelo/variante, sem reservas, só com a ferramenta nativa — o turno principal não mistura
 * ferramenta nativa com as do CRM. Não há tabela de modelos: sem ferramenta no provedor, com a API recusando ou com o
 * modelo sem buscar (nenhuma fonte), o motor fica `indisponivel` nesta tentativa e a busca passa ao próximo motor.
 *
 * A leitura de páginas usa o leitor nativo do provedor quando existe (Gemini `url_context`, Claude `web_fetch`); sem
 * ele, ou quando falha, o servidor abre a página direto (`readPagesDirect`). O consumo (tokens) das chamadas é o do uso
 * de IA do contexto; a taxa por busca cobrada por alguns provedores não entra na tabela de preços.
 */

const LABEL = "Nativo"
const CALL_TIMEOUT_MS = 120_000

const SEARCH_INSTRUCTIONS =
    "Você é um buscador. Use a ferramenta de busca na web para responder à consulta e devolva SOMENTE um array JSON, sem texto antes ou depois, no formato " +
    '[{"titulo": "...", "url": "https://...", "trecho": "..."}]. Use só páginas que a busca encontrou, com o endereço real da página, e no trecho o que a página diz (sem inventar).'

const READ_INSTRUCTIONS =
    "Você é um leitor de páginas. Use a ferramenta de leitura para abrir cada endereço pedido e devolva SOMENTE um array JSON, sem texto antes ou depois, no formato " +
    '[{"url": "...", "titulo": "...", "texto": "..."}], com o texto principal de cada página transcrito fielmente (contatos, endereço, telefones e números como aparecem). Página que não abriu: "texto": "" e "erro": "motivo".'

const searchItemSchema = z.object({ titulo: z.string().catch(""), url: z.string(), trecho: z.string().catch("") })
const pageItemSchema = z.object({ url: z.string(), titulo: z.string().catch(""), texto: z.string().catch(""), erro: z.string().nullish().catch(null) })

const isHttpUrl = (value: string) => /^https?:\/\/\S+$/i.test(value)

/** Primeiro array JSON do texto do modelo (tolerante a cercas de código e texto em volta). */
export function parseJsonArray<T>(text: string, schema: z.ZodType<T>): T[] {
    const start = text.indexOf("[")
    const end = text.lastIndexOf("]")
    if (start < 0 || end <= start) return []
    try {
        const raw = JSON.parse(text.slice(start, end + 1)) as unknown
        if (!Array.isArray(raw)) return []
        return raw.flatMap((item) => {
            const parsed = schema.safeParse(item)
            return parsed.success ? [parsed.data] : []
        })
    } catch {
        return []
    }
}

const unavailable = (error: string, startedAt: number) => ({ ok: false as const, error, durationMs: Date.now() - startedAt, tipo: "indisponivel" as const })

/** A chamada falhou no provedor ou a resposta não serve: o Nativo fica indisponível nesta tentativa (cancelamento = erro). */
function failureOf(result: Extract<AiGenerateResult, { ok: false }>, startedAt: number) {
    if (result.failure === "aborted") return { ok: false as const, error: "A busca foi interrompida", durationMs: Date.now() - startedAt, tipo: "erro" as const }
    return unavailable("O modelo em uso não fez a busca nativa", startedAt)
}

async function nativeTools(choice: AiModelChoice) {
    const { nativeWebTools } = await import("@nandobfer/integracoes/ia/server")
    return nativeWebTools(choice.provider, choice.model)
}

function call(ctx: WebSearchContext, choice: AiModelChoice, input: { instructions: string; prompt: string; tool: Tool; signal?: AbortSignal }) {
    return generateAi({
        provider: choice.provider,
        model: choice.model,
        variant: choice.variant ?? null,
        fallbacks: [],
        instructions: input.instructions,
        prompt: input.prompt,
        tools: { web: input.tool },
        timeoutMs: CALL_TIMEOUT_MS,
        signal: input.signal,
        usage: { feature: ctx.feature, companyId: ctx.companyId },
        onUsage: ctx.onUsage,
    })
}

async function nativeSearch(ctx: WebSearchContext, query: WebSearchQuery): Promise<WebSearchOutcome<WebSearchResult[]>> {
    const startedAt = Date.now()
    const choice = ctx.modelo()
    if (!choice) return unavailable("Sem modelo em andamento para a busca nativa", startedAt)
    const tools = await nativeTools(choice)
    if (!tools.busca) return unavailable("O provedor do modelo em uso não tem busca nativa", startedAt)
    const result = await call(ctx, choice, {
        instructions: SEARCH_INSTRUCTIONS,
        prompt: `Consulta: ${query.consulta}\nTraga até ${query.quantidade} resultados.`,
        tool: tools.busca as Tool,
        signal: query.signal,
    })
    if (!result.ok) return failureOf(result, startedAt)
    // Sem nenhuma fonte o modelo não buscou: o que ele escrever não vem da web.
    if (!result.sources.length) return unavailable("O modelo em uso não fez a busca nativa", startedAt)
    const max = query.maxCaracteres
    const cut = (text: string) => (max ? text.slice(0, max) : text)
    const listed = parseJsonArray(result.text, searchItemSchema).filter((item) => isHttpUrl(item.url))
    const items: WebSearchResult[] = listed.length
        ? listed.map((item) => ({ titulo: item.titulo || item.url, url: item.url, texto: cut(item.trecho) }))
        : result.sources.map((source) => ({ titulo: source.titulo ?? source.url, url: source.url, texto: "" }))
    return { ok: true, data: items.slice(0, query.quantidade), durationMs: Date.now() - startedAt, motor: LABEL }
}

async function nativeRead(ctx: WebSearchContext, query: WebContentsQuery): Promise<WebSearchOutcome<WebPageContent[]> | null> {
    const choice = ctx.modelo()
    if (!choice) return null
    const tools = await nativeTools(choice)
    if (!tools.leitura) return null
    const startedAt = Date.now()
    const result = await call(ctx, choice, { instructions: READ_INSTRUCTIONS, prompt: `Leia estas páginas:\n${query.urls.join("\n")}`, tool: tools.leitura as Tool, signal: query.signal })
    if (!result.ok) return null
    const max = query.maxCaracteres
    const byUrl = new Map(parseJsonArray(result.text, pageItemSchema).map((page) => [page.url, page]))
    const pages = query.urls.map((url): WebPageContent => {
        const page = byUrl.get(url)
        if (!page || !page.texto) return { url, titulo: page?.titulo ?? "", texto: "", erro: page?.erro || "O modelo não leu a página" }
        return { url, titulo: page.titulo, texto: max ? page.texto.slice(0, max) : page.texto }
    })
    if (pages.every((page) => page.erro)) return null
    return { ok: true, data: pages, durationMs: Date.now() - startedAt, motor: LABEL }
}

export function createNativeEngine(ctx: WebSearchContext): WebSearchEngine {
    return {
        search: (query) => nativeSearch(ctx, query),
        async contents(query) {
            if (query.signal?.aborted) return { ok: false, error: "A leitura foi interrompida", durationMs: 0, tipo: "erro" }
            const native = await nativeRead(ctx, query)
            if (native) return native
            const direct = await readPagesDirect(query)
            return direct.ok ? { ...direct, motor: LABEL } : direct
        },
    }
}
