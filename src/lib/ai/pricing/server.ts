import { configureModelsDev, loadModelsDevCatalog as loadFromModule, loadPriceCatalog, resetPriceCatalogsForTests, type CatalogCopy } from "@nandobfer/integracoes/models-dev/server"
import { AiPriceCatalog } from "@/lib/db/models/AiPriceCatalog"
import { loggerFor } from "@/lib/logger"
import type { AiBilling } from "@nandobfer/integracoes/modules/integrations/ia/ai/provider-cost"
import { commandCodePrice, type CommandCodePricing } from "./command-code"
import { listCostOf, missingCost, reportedListCost } from "./compute"
import { DEEPSEEK_DEFAULT_HOLIDAYS_TEXT, deepseekPrice, parseHolidayList } from "./deepseek"
import { JEV_PRICE } from "./jev"
import { isModelsDevProvider, modelsDevPrice } from "./models-dev"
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

/** Catálogo do Command Code com os preços (público, sem chave). */
export const COMMAND_CODE_PRICING_URL = "https://api.commandcode.ai/provider/v1/models?view=client"

// Cópias dos catálogos de preço pelo módulo `/models-dev` (ZC-71): memória por 6 h, última cópia boa no banco
// (`ai_price_catalogs`, o modelo do CRM) e a janela sem nova busca depois de uma falha.
export const MODELS_DEV_MODULE_OPTIONS = { model: () => AiPriceCatalog }
configureModelsDev(MODELS_DEV_MODULE_OPTIONS)

export { PRICE_CATALOG_FAILURE_BACKOFF_MS, PRICE_CATALOG_TIMEOUT_MS } from "@nandobfer/integracoes/models-dev/server"

/** Somente testes: zera as cópias em memória. */
export function resetPricingCacheForTests(): void {
    resetPriceCatalogsForTests()
}

const errorText = (error: unknown) => (error instanceof Error ? error.message : String(error))

async function getJson(integrationId: "models_dev" | "ai_command_code" | "ai_vercel_gateway", label: string, url: string, signal: AbortSignal): Promise<unknown> {
    const { debugFetch, integrationDebug } = await import("@/lib/integrations/debug")
    const res = await debugFetch(integrationDebug(integrationId), label, url, { headers: { Accept: "application/json" }, cache: "no-store", signal })
    if (!res.ok) throw new Error(`${label} respondeu HTTP ${res.status}`)
    return res.json()
}

/** Catálogo do models.dev (Anthropic, OpenAI, Gemini), pelo módulo `/models-dev`. `fresh` relê (teste da integração). */
export async function loadModelsDevCatalog(...args: Parameters<typeof loadFromModule>): ReturnType<typeof loadFromModule> {
    // O módulo lê a URL na integração pela central: ela sobe no primeiro uso.
    await import("@/lib/integrations/runtime")
    return loadFromModule(...args)
}

/**
 * Preços do Command Code pelo catálogo público `?view=client` (o único que traz `pricing`). A geração continua no
 * catálogo padrão, que é o que traz `supported_endpoints` (o `?view=client` não traz a rota de cada modelo).
 */
export function loadCommandCodePricing(signal?: AbortSignal): Promise<CatalogCopy<Record<string, CommandCodePricing>> | null> {
    return loadPriceCatalog(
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
    return loadPriceCatalog(
        "vercel-gateway",
        "Catálogo do Vercel AI Gateway",
        async (timed) => {
            const { VERCEL_GATEWAY_MODELS_URL } = await import("@nandobfer/integracoes/modules/integrations/ia/ai/vercel-gateway-models")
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
