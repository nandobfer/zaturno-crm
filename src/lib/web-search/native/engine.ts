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
 * Cada resultado da busca é uma fonte devolvida pelo provedor; o trecho do modelo só entra quando cita a mesma página.
 * A leitura de páginas usa o leitor nativo do provedor quando existe (Gemini `url_context`, Claude `web_fetch`) e só vale
 * para a página que o provedor comprovou ter lido; sem leitor, sem comprovação ou com falha, o servidor abre a página
 * direto (`readPagesDirect`). O consumo (tokens) das chamadas é o do uso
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
const transient = (error: string, startedAt: number) => ({ ok: false as const, error, durationMs: Date.now() - startedAt, tipo: "erro" as const })

/**
 * Falha da chamada pela forma estruturada do erro: cancelamento e falha passageira do provedor (rede, 5xx, 408,
 * tempo-limite) valem só para esta chamada (`erro`); recusa da ferramenta, limite de uso ou resposta inutilizável deixam
 * o Nativo indisponível nesta tentativa de modelo.
 */
function failureOf(result: Extract<AiGenerateResult, { ok: false }>, startedAt: number) {
    if (result.failure === "aborted") return transient("A busca foi interrompida", startedAt)
    if (result.transient) return transient("O provedor não respondeu agora", startedAt)
    return unavailable("O modelo em uso não fez a busca nativa", startedAt)
}

async function lib() {
    return import("@nandobfer/integracoes/ia/server")
}

async function call(ctx: WebSearchContext, choice: AiModelChoice, input: { instructions: string; prompt: string; tool: Tool; signal?: AbortSignal }) {
    let steps: readonly unknown[] = []
    const result = await generateAi({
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
        onSteps: (value) => {
            steps = value
        },
    })
    return { result, steps }
}
async function nativeSearch(ctx: WebSearchContext, query: WebSearchQuery): Promise<WebSearchOutcome<WebSearchResult[]>> {
    const startedAt = Date.now()
    const choice = ctx.modelo()
    if (!choice) return unavailable("Sem modelo em andamento para a busca nativa", startedAt)
    const tools = await (await lib()).nativeWebTools(choice.provider, choice.model)
    if (!tools.busca) return unavailable("O provedor do modelo em uso não tem busca nativa", startedAt)
    const { result } = await call(ctx, choice, {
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
    // Cada resultado é uma fonte devolvida pelo PROVEDOR. O trecho escrito pelo modelo só entra quando o item do JSON é
    // a mesma página citada; sem esse vínculo (outra página, ou citação por redirecionamento), vai a fonte sem trecho.
    // As fontes que o modelo selecionou (na ordem da lista dele) vêm primeiro; as demais só preenchem as vagas restantes.
    const listed = parseJsonArray(result.text, searchItemSchema).filter((item) => isHttpUrl(item.url))
    const selected: WebSearchResult[] = []
    const used = new Set<number>()
    for (const item of listed) {
        const index = result.sources.findIndex((source, position) => !used.has(position) && sameUrl(item.url, source.url))
        if (index < 0) continue
        used.add(index)
        const source = result.sources[index]!
        selected.push({ titulo: item.titulo || source.titulo || source.url, url: source.url, texto: cut(item.trecho) })
    }
    const others = result.sources.filter((_, position) => !used.has(position)).map((source) => ({ titulo: source.titulo ?? source.url, url: source.url, texto: "" }))
    return { ok: true, data: [...selected, ...others].slice(0, query.quantidade), durationMs: Date.now() - startedAt, motor: LABEL }
}

/** Endereço normalizado: host sem `www.`, caminho sem a barra final e query sem os parâmetros de rastreio (`utm_*`). */
function normalizedUrl(value: string): string | null {
    try {
        const url = new URL(value)
        const params = [...url.searchParams.entries()].filter(([key]) => !/^utm_/i.test(key)).sort(([a], [b]) => a.localeCompare(b))
        const search = params.length ? `?${new URLSearchParams(params).toString()}` : ""
        return `${url.hostname.toLowerCase().replace(/^www\./, "")}${url.pathname.replace(/\/+$/, "")}${search}`
    } catch {
        return null
    }
}

/** Mesma página (busca e evidência de leitura). */
function sameUrl(a: string, b: string): boolean {
    const x = normalizedUrl(a)
    return x !== null ? x === normalizedUrl(b) : a === b
}

/**
 * Leitura nativa com EVIDÊNCIA do provedor (ZC-85): só vale a página que o provedor comprovou ter lido
 * (`nativeReadEvidence`); o texto literal devolvido pelo provedor tem preferência, e a transcrição do modelo sai marcada
 * (`transcrito`). Com `literal`, só o texto literal vale. As páginas sem leitura comprovada ficam para a leitura direta.
 */
async function nativeRead(ctx: WebSearchContext, query: WebContentsQuery): Promise<Map<string, WebPageContent>> {
    const read = new Map<string, WebPageContent>()
    const choice = ctx.modelo()
    if (!choice) return read
    const { nativeWebTools, nativeReadEvidence } = await lib()
    const tools = await nativeWebTools(choice.provider, choice.model)
    if (!tools.leitura) return read
    const { result, steps } = await call(ctx, choice, { instructions: READ_INSTRUCTIONS, prompt: `Leia estas páginas:\n${query.urls.join("\n")}`, tool: tools.leitura as Tool, signal: query.signal })
    if (!result.ok) return read
    const evidence = nativeReadEvidence(steps)
    const written = parseJsonArray(result.text, pageItemSchema)
    const max = query.maxCaracteres
    const cut = (text: string) => (max ? text.slice(0, max) : text)
    for (const url of query.urls) {
        const proof = evidence.find((item) => sameUrl(item.url, url))
        if (!proof) continue
        const page = written.find((item) => sameUrl(item.url, url))
        // Texto literal do provedor: o título também só pode vir dele (o escrito pelo modelo não entra); sem título, vazio.
        if (proof.texto) read.set(url, { url, titulo: "", texto: cut(proof.texto) })
        else if (!query.literal && page?.texto) read.set(url, { url, titulo: page.titulo, texto: cut(page.texto), transcrito: true })
    }
    return read
}

export function createNativeEngine(ctx: WebSearchContext): WebSearchEngine {
    return {
        search: (query) => nativeSearch(ctx, query),
        async contents(query) {
            const startedAt = Date.now()
            if (query.signal?.aborted) return { ok: false, error: "A leitura foi interrompida", durationMs: 0, tipo: "erro" }
            const native = await nativeRead(ctx, query)
            const missing = query.urls.filter((url) => !native.has(url))
            const direct = missing.length ? await readPagesDirect({ ...query, urls: missing }) : null
            const directPages = new Map((direct?.ok ? direct.data : []).map((page) => [page.url, page]))
            const pages = query.urls.map((url): WebPageContent => native.get(url) ?? directPages.get(url) ?? { url, titulo: "", texto: "", erro: "Não foi possível abrir a página" })
            if (pages.every((page) => page.erro)) return { ok: false, error: "Nenhuma página abriu", durationMs: Date.now() - startedAt, tipo: "erro" }
            return { ok: true, data: pages, custoUsd: 0, durationMs: Date.now() - startedAt, motor: LABEL }
        },
    }
}
