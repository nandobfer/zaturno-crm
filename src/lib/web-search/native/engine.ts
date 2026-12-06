import type { Tool } from "ai"
import { z } from "zod"
import { generateAi, type AiGenerateResult, type AiSource } from "@/lib/ai/generate"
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
 * Os resultados da busca só valem com respaldo nas fontes devolvidas pelo provedor (o JSON do modelo sozinho não basta).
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

/** Host sem `www.`, em minúsculas; `null` quando não é um endereço http(s). */
export function hostOf(value: string): string | null {
    try {
        const url = new URL(value)
        return url.protocol === "http:" || url.protocol === "https:" ? url.hostname.toLowerCase().replace(/^www\./, "") : null
    } catch {
        return null
    }
}

/** Título de fonte que é um domínio (o Gemini cita a fonte pelo domínio e um endereço de redirecionamento do Google). */
const domainOf = (title: string | null) => (title && /^[a-z0-9.-]+\.[a-z]{2,}$/i.test(title.trim()) ? title.trim().toLowerCase().replace(/^www\./, "") : null)

/**
 * Hosts que a busca do PROVEDOR devolveu (fontes): o do endereço e, quando o título é um domínio, o do título. Um item do
 * JSON do modelo só vale com o host (ou um subdomínio dele) entre essas fontes.
 */
export function backedBy(sources: readonly AiSource[]) {
    const hosts = new Set<string>()
    for (const source of sources) {
        const host = hostOf(source.url)
        if (host) hosts.add(host)
        const domain = domainOf(source.titulo)
        if (domain) hosts.add(domain)
    }
    return (url: string) => {
        const host = hostOf(url)
        return Boolean(host) && [...hosts].some((known) => host === known || host!.endsWith(`.${known}`))
    }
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
    // Só os itens com respaldo numa fonte devolvida pelo provedor: endereço sem respaldo é descartado.
    const backed = backedBy(result.sources)
    const listed = parseJsonArray(result.text, searchItemSchema).filter((item) => isHttpUrl(item.url) && backed(item.url))
    const items: WebSearchResult[] = listed.length
        ? listed.map((item) => ({ titulo: item.titulo || item.url, url: item.url, texto: cut(item.trecho) }))
        : result.sources.map((source) => ({ titulo: source.titulo ?? source.url, url: source.url, texto: "" }))
    return { ok: true, data: items.slice(0, query.quantidade), durationMs: Date.now() - startedAt, motor: LABEL }
}

/** Mesmo endereço para a evidência: host sem `www.` e caminho sem a barra final (query preservada). */
function sameUrl(a: string, b: string): boolean {
    try {
        const x = new URL(a)
        const y = new URL(b)
        const path = (url: URL) => url.pathname.replace(/\/+$/, "")
        return x.hostname.replace(/^www\./, "") === y.hostname.replace(/^www\./, "") && path(x) === path(y) && x.search === y.search
    } catch {
        return a === b
    }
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
        if (proof.texto) read.set(url, { url, titulo: page?.titulo ?? "", texto: cut(proof.texto) })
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
