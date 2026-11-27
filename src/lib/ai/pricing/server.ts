import { loggerFor } from "@/lib/logger"
import type { AiBilling } from "../provider-cost"
import { commandCodePrice, type CommandCodePricing } from "./command-code"
import { listCostOf, missingCost, reportedListCost } from "./compute"
import { DEEPSEEK_DEFAULT_HOLIDAYS_TEXT, deepseekPrice, parseHolidayList } from "./deepseek"
import { JEV_PRICE } from "./jev"
import { isModelsDevProvider, modelsDevPrice, parseModelsDevCatalog, type ModelsDevCatalog } from "./models-dev"
import type { ListCost, ModelPrice, TokenBreakdown } from "./types"
import { parseVercelGatewayPricing, vercelGatewayPrice, type VercelGatewayPricingCatalog } from "./vercel-gateway"

/**
 * Custo de tabela no servidor (ZC-63, portado do Opex OPE-203). `createStepPricer` carrega a tabela do provedor UMA
 * vez por chamada — com prazo próprio e o sinal de quem pediu — e calcula cada etapa de forma síncrona. Fonte que
 * falha ou estoura o prazo: vale a última cópia boa (memória, depois o banco), com aviso no log; sem cópia, as
 * etapas ficam sem preço com o motivo. Cancelamento de quem pediu propaga (nunca vira "sem preço").
 *
 * Só no CRM: Vercel AI Gateway (o custo informado na resposta; "0" — BYOK — ou sem custo usa o catálogo público
 * do Gateway) e JEV (tarifa fixa).
 */

const log = () => loggerFor({ module: "ai", feature: "pricing" })

export const PRICE_CATALOG_TIMEOUT_MS = 8_000
const CATALOG_TTL_MS = 6 * 60 * 60_000
/** Catálogo do Command Code com os preços (público, sem chave). */
export const COMMAND_CODE_PRICING_URL = "https://api.commandcode.ai/provider/v1/models?view=client"
const PERSIST_EVERY_MS = 60 * 60_000
/**
 * Depois de uma falha da fonte, as chamadas seguintes não tentam de novo por este prazo: usam a última cópia boa ou
 * ficam sem preço, sem esperar o prazo da busca (a geração aguarda o preço antes de responder).
 */
export const PRICE_CATALOG_FAILURE_BACKOFF_MS = 90_000

interface CatalogCopy<T> {
    data: T
    at: string
}

type LoadedCopy = CatalogCopy<unknown> & { loadedAt: number }

interface PricingStore {
    copies: Map<string, LoadedCopy>
    persistedAt: Map<string, number>
    /** Instante da última falha de cada fonte (janela `PRICE_CATALOG_FAILURE_BACKOFF_MS`). */
    failedAt: Map<string, number>
}

const globalStore = globalThis as typeof globalThis & { __aiPricingStore?: PricingStore }
const store = (): PricingStore => (globalStore.__aiPricingStore ??= { copies: new Map(), persistedAt: new Map(), failedAt: new Map() })

/** Somente testes: zera as cópias em memória. */
export function resetPricingCacheForTests(): void {
    globalStore.__aiPricingStore = undefined
}

const errorText = (error: unknown) => (error instanceof Error ? error.message : String(error))

function withTimeout(signal: AbortSignal | undefined, ms: number): AbortSignal {
    const timeout = AbortSignal.timeout(ms)
    return signal ? AbortSignal.any([signal, timeout]) : timeout
}

async function persistCopy(source: string, data: unknown): Promise<void> {
    const state = store()
    if (Date.now() - (state.persistedAt.get(source) ?? 0) < PERSIST_EVERY_MS) return
    state.persistedAt.set(source, Date.now())
    try {
        const [{ dbConnect }, { AiPriceCatalog }] = await Promise.all([import("@/lib/db"), import("@/lib/db/models/AiPriceCatalog")])
        await dbConnect()
        await AiPriceCatalog.updateOne({ source }, { $set: { data, fetchedAt: new Date() } }, { upsert: true })
    } catch (error) {
        log().warn({ source, err: errorText(error) }, "[ai] falha ao gravar a cópia do catálogo de preços")
    }
}

async function storedCopy<T>(source: string): Promise<CatalogCopy<T> | null> {
    try {
        const [{ dbConnect }, { AiPriceCatalog }] = await Promise.all([import("@/lib/db"), import("@/lib/db/models/AiPriceCatalog")])
        await dbConnect()
        const doc = await AiPriceCatalog.findOne({ source }).lean()
        return doc?.data ? { data: doc.data as T, at: new Date(doc.fetchedAt).toISOString() } : null
    } catch (error) {
        log().warn({ source, err: errorText(error) }, "[ai] cópia do catálogo de preços indisponível no banco")
        return null
    }
}

/**
 * Catálogo de uma fonte pública: memória por 6 h; falhou (ou estourou o prazo), a última cópia boa em memória e
 * depois a do banco, com aviso no log; sem cópia, `null`. Cancelamento de quem pediu propaga. A falha fica registrada
 * por `PRICE_CATALOG_FAILURE_BACKOFF_MS`: nessa janela não há nova busca (nem novo aviso), só a cópia ou `null`.
 * `fresh` (teste da integração) sempre busca.
 */
async function loadCatalog<T>(source: string, label: string, fetchCatalog: (signal: AbortSignal) => Promise<T>, signal?: AbortSignal, fresh = false): Promise<CatalogCopy<T> | null> {
    const state = store()
    const cached = state.copies.get(source) as (CatalogCopy<T> & { loadedAt: number }) | undefined
    if (!fresh && cached && Date.now() - cached.loadedAt < CATALOG_TTL_MS) return cached
    if (!fresh && Date.now() - (state.failedAt.get(source) ?? -Infinity) < PRICE_CATALOG_FAILURE_BACKOFF_MS) return cached ?? null
    try {
        const data = await fetchCatalog(withTimeout(signal, PRICE_CATALOG_TIMEOUT_MS))
        const copy = { data, at: new Date().toISOString(), loadedAt: Date.now() }
        state.copies.set(source, copy)
        state.failedAt.delete(source)
        void persistCopy(source, data)
        return copy
    } catch (error) {
        if (signal?.aborted) throw error
        state.failedAt.set(source, Date.now())
        if (cached) {
            log().warn({ source, err: errorText(error) }, `[ai] ${label} indisponível; usando o último catálogo de preços lido`)
            return cached
        }
        const stored = await storedCopy<T>(source)
        if (stored) {
            log().warn({ source, err: errorText(error), at: stored.at }, `[ai] ${label} indisponível; usando a cópia do catálogo de preços gravada no banco`)
            state.copies.set(source, { ...stored, loadedAt: 0 })
            return stored
        }
        log().warn({ source, err: errorText(error) }, `[ai] ${label} indisponível e sem cópia anterior: chamadas sem preço`)
        return null
    }
}

async function getJson(integrationId: "models_dev" | "ai_command_code" | "ai_vercel_gateway", label: string, url: string, signal: AbortSignal): Promise<unknown> {
    const { debugFetch, integrationDebug } = await import("@/lib/integrations/debug")
    const res = await debugFetch(integrationDebug(integrationId), label, url, { headers: { Accept: "application/json" }, cache: "no-store", signal })
    if (!res.ok) throw new Error(`${label} respondeu HTTP ${res.status}`)
    return res.json()
}

/** Catálogo do models.dev (Anthropic, OpenAI, Gemini). `fresh` relê (teste da integração). */
export function loadModelsDevCatalog(signal?: AbortSignal, options: { fresh?: boolean } = {}): Promise<CatalogCopy<ModelsDevCatalog> | null> {
    return loadCatalog(
        "models.dev",
        "models.dev",
        async (timed) => {
            const { getIntegrationConfig } = await import("@/lib/integrations/config")
            const { apiUrl } = await getIntegrationConfig("models_dev")
            const catalog = parseModelsDevCatalog(await getJson("models_dev", "models.dev", apiUrl, timed))
            if (!Object.values(catalog).some((models) => models && Object.keys(models).length)) throw new Error("Catálogo do models.dev sem os provedores esperados")
            return catalog
        },
        signal,
        options.fresh,
    )
}

/**
 * Preços do Command Code pelo catálogo público `?view=client` (o único que traz `pricing`). A geração continua no
 * catálogo padrão, que é o que traz `supported_endpoints` (o `?view=client` não traz a rota de cada modelo).
 */
export function loadCommandCodePricing(signal?: AbortSignal): Promise<CatalogCopy<Record<string, CommandCodePricing>> | null> {
    return loadCatalog(
        "command-code",
        "Catálogo do Command Code",
        async (timed) => {
            const body = (await getJson("ai_command_code", "Command Code", COMMAND_CODE_PRICING_URL, timed)) as { data?: { id?: unknown; pricing?: CommandCodePricing | null }[] } | null
            const pricing: Record<string, CommandCodePricing> = {}
            for (const model of Array.isArray(body?.data) ? body.data : []) if (typeof model?.id === "string" && model.pricing) pricing[model.id] = model.pricing
            if (!Object.keys(pricing).length) throw new Error("Catálogo do Command Code sem preços")
            return pricing
        },
        signal,
    )
}

/** Preços do catálogo público do Vercel AI Gateway (`/v1/models`). */
export function loadVercelGatewayPricing(signal?: AbortSignal): Promise<CatalogCopy<VercelGatewayPricingCatalog> | null> {
    return loadCatalog(
        "vercel-gateway",
        "Catálogo do Vercel AI Gateway",
        async (timed) => {
            const { VERCEL_GATEWAY_MODELS_URL } = await import("../vercel-gateway-models")
            const catalog = parseVercelGatewayPricing(await getJson("ai_vercel_gateway", "Vercel AI Gateway", VERCEL_GATEWAY_MODELS_URL, timed))
            if (!Object.keys(catalog).length) throw new Error("Catálogo do Vercel AI Gateway sem preços")
            return catalog
        },
        signal,
    )
}

async function deepseekHolidays(): Promise<Set<string>> {
    try {
        const { getIntegrationConfig } = await import("@/lib/integrations/config")
        return parseHolidayList((await getIntegrationConfig("ai_deepseek")).offPeakHolidays ?? DEEPSEEK_DEFAULT_HOLIDAYS_TEXT)
    } catch (error) {
        log().warn({ err: errorText(error) }, "[ai] feriados do DeepSeek indisponíveis: nenhum feriado considerado")
        return new Set()
    }
}

export interface StepPricer {
    /**
     * Custo de tabela da etapa da chamada que começou em `at`. `billing` = custo informado pelo OpenCode Go;
     * `reportedUsd` = custo informado pelo Vercel AI Gateway na etapa (`null` = não informou).
     */
    price(tokens: TokenBreakdown, at: Date, billing?: AiBilling | null, reportedUsd?: number | null): ListCost
}

/** Preço fixo carregado (ou o motivo de não haver preço). */
function fromPrice(price: ModelPrice | null, reason: string, source: ListCost["source"]): StepPricer {
    return { price: (tokens) => (price ? listCostOf(tokens, price) : missingCost(reason, source)) }
}

/**
 * Prepara o preço do modelo para um turno. Lança só quando `signal` foi cancelado; qualquer outra falha vira um
 * pricer sem preço (com o motivo) para não segurar o turno.
 */
export async function createStepPricer(input: { provider: string; model: string; signal?: AbortSignal }): Promise<StepPricer> {
    const { provider, model, signal } = input
    if (provider === "opencode-go") return { price: (_tokens, _at, billing) => reportedListCost(billing?.listCostUsd, "opencode-go-response") }
    if (provider === "deepseek") {
        const holidays = await deepseekHolidays()
        return {
            price: (tokens, at) => {
                const price = deepseekPrice(model, at, holidays)
                return price ? listCostOf(tokens, price) : missingCost(`O modelo ${model} não está na tabela oficial do DeepSeek`, "deepseek-table")
            },
        }
    }
    if (provider === "command-code") {
        const catalog = await loadCommandCodePricing(signal)
        if (!catalog) return fromPrice(null, "Catálogo de preços do Command Code indisponível", "command-code-catalog")
        return fromPrice(commandCodePrice(catalog.data[model], catalog.at), `O modelo ${model} não tem preço no catálogo do Command Code`, "command-code-catalog")
    }
    if (provider === "jev") return { price: (tokens) => listCostOf({ ...tokens, output: tokens.output ?? 0 }, JEV_PRICE) }
    if (provider === "vercel-gateway") {
        // Preço informado pela resposta vale direto; o catálogo cobre o custo "0" (BYOK) e a etapa sem custo.
        const catalog = await loadVercelGatewayPricing(signal)
        return {
            price: (tokens, _at, _billing, reportedUsd) => {
                if (typeof reportedUsd === "number" && Number.isFinite(reportedUsd) && reportedUsd > 0) return reportedListCost(reportedUsd, "vercel-gateway-reported")
                if (!catalog) return missingCost("Catálogo de preços do Vercel AI Gateway indisponível", "vercel-gateway-catalog")
                const price = vercelGatewayPrice(catalog.data[model], catalog.at)
                return price ? listCostOf(tokens, price) : missingCost(`O modelo ${model} não tem preço no catálogo do Vercel AI Gateway`, "vercel-gateway-catalog")
            },
        }
    }
    if (isModelsDevProvider(provider)) {
        const catalog = await loadModelsDevCatalog(signal)
        if (!catalog) return fromPrice(null, "Catálogo de preços do models.dev indisponível", "models.dev")
        return fromPrice(modelsDevPrice(catalog.data, provider, model, catalog.at), `O modelo ${model} não tem preço no models.dev`, "models.dev")
    }
    return fromPrice(null, `O provedor ${provider} não tem tabela de preço`, null)
}
