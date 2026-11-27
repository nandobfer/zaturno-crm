import { OPENCODE_GO_USER_AGENT } from "@/lib/ai/opencode-go-models"
import { debugFetch, integrationDebug } from "@/lib/integrations/debug"
import { goCostByDaySchema, goStatusSchema, type GoStatus } from "./go-schemas"

/**
 * Cliente da API do Console do OpenCode Go (SOMENTE servidor; portado do Opex, OPE-167/OPE-203), com a chave
 * `oc_sk_` do chaveiro. Usado só pela rotina `ai-subscription-days`, nunca no caminho da geração. Toda chamada leva
 * o `User-Agent` do CRM (sem ele o Cloudflare responde 403 "Error 1010") e prazo próprio. O debug registra só método,
 * URL, cabeçalhos mascarados e status: o corpo (com dados de pagamento no `go/status`) não é logado, e o Zod
 * descarta o que não é usado.
 */

export const OPENCODE_CONSOLE_API_URL = "https://opencode.ai/console/api"
const LABEL = "OpenCode Go (Console)"
const GO_REQUEST_TIMEOUT_MS = 15_000
/** Janelas do Console que identificam a assinatura (com o ciclo). */
const GO_METER_IDS = ["fiveHour", "week", "month"] as const

export const GO_CONSOLE_FORMAT_MESSAGE = "O Console do OpenCode Go respondeu num formato não reconhecido: a API interna pode ter mudado."

/** Mensagem pt-BR para uma resposta de erro do Console. */
export function goConsoleStatusMessage(status: number, body = ""): string {
    if (status === 401) return "O OpenCode Go recusou a chave (HTTP 401). Confira a chave em uso em Integrações › Inteligência artificial › OpenCode Go."
    if (status === 403 && /\b1010\b/.test(body)) return "O Cloudflare bloqueou o acesso ao Console do OpenCode Go (Error 1010). Tente novamente mais tarde."
    if (status === 403) return "A chave não tem acesso ao Console do OpenCode Go (HTTP 403)."
    if (status === 404) return "O Console do OpenCode Go não tem mais este endpoint (HTTP 404): a API interna mudou."
    if (status === 429) return "O Console do OpenCode Go limitou as consultas (HTTP 429). Tente novamente em alguns minutos."
    return `O Console do OpenCode Go respondeu HTTP ${status}.`
}

/**
 * Identidade estável de uma assinatura: ciclo (`startsAt`/`endsAt`, ao milissegundo) e os limites das três janelas.
 * Uso e resets ficam de fora: duas chaves do mesmo workspace lidas em instantes diferentes continuam sendo a mesma
 * assinatura.
 */
export function goSubscriptionSignature(status: GoStatus): string {
    const limits = GO_METER_IDS.map((id) => status.access.meters[id].limitMicroCents)
    return [status.access.startsAt, status.access.endsAt, ...limits].join("|")
}

export class GoConsoleError extends Error {
    constructor(
        message: string,
        readonly status: number | null,
    ) {
        super(message)
        this.name = "GoConsoleError"
    }
}

async function consoleGet(apiKey: string, path: string, signal?: AbortSignal): Promise<unknown> {
    const timeout = AbortSignal.timeout(GO_REQUEST_TIMEOUT_MS)
    let res: Response
    try {
        res = await debugFetch(integrationDebug("ai_opencode_go"), LABEL, `${OPENCODE_CONSOLE_API_URL}${path}`, {
            headers: { Authorization: `Bearer ${apiKey}`, Accept: "application/json", "User-Agent": OPENCODE_GO_USER_AGENT },
            cache: "no-store",
            signal: signal ? AbortSignal.any([signal, timeout]) : timeout,
        })
    } catch (error) {
        if (signal?.aborted) throw error
        throw new GoConsoleError(`Não foi possível conectar ao Console do OpenCode Go: ${error instanceof Error ? error.message : String(error)}`, null)
    }
    if (!res.ok) {
        const body = await res.text().catch(() => "")
        throw new GoConsoleError(goConsoleStatusMessage(res.status, body), res.status)
    }
    try {
        return await res.json()
    } catch {
        throw new GoConsoleError(GO_CONSOLE_FORMAT_MESSAGE, res.status)
    }
}

/** `GET /go/status`: ciclo e medidores (5h, semana, mês), sem os campos de pagamento. */
export async function fetchGoStatus(apiKey: string, signal?: AbortSignal): Promise<GoStatus> {
    const parsed = goStatusSchema.safeParse(await consoleGet(apiKey, "/go/status", signal))
    if (!parsed.success) throw new GoConsoleError(GO_CONSOLE_FORMAT_MESSAGE, 200)
    return parsed.data
}

/** `GET /usage/cost-by-day`: custo real por dia UTC (micro-cents). */
export async function fetchGoCostByDay(apiKey: string, from: string, to: string, signal?: AbortSignal): Promise<Map<string, number>> {
    const parsed = goCostByDaySchema.safeParse(await consoleGet(apiKey, `/usage/cost-by-day?from=${from}&to=${to}`, signal))
    if (!parsed.success) throw new GoConsoleError(GO_CONSOLE_FORMAT_MESSAGE, 200)
    return new Map(parsed.data.map((day) => [day.date, day.totalCostMicroCents]))
}
