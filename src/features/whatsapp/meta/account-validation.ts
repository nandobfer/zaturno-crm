import { graphRequest, type GraphError, type GraphResult } from "./graph-client"
import { messagingTierLimit } from "@/features/campaigns/utils/messaging-tier"
import type { WhatsAppNumberStatus } from "@/lib/db/models/WhatsAppNumber"

/**
 * Validação e leitura do número na Meta (cópia do `GraphWhatsAppBusinessAccountProvider` do
 * orquestrador antigo, AS-5/AS-1): `debug_token` com o app do número, nó do número, número dentro da
 * WABA, assinatura do app na WABA (`subscribed_apps`) e `/register` (AS-7). Nunca lança. Os motivos
 * em pt-BR apontam o campo (`field`) para a tela marcar.
 */

export type NumberField = "wabaId" | "phoneNumberId" | "accessToken" | "appId" | "appSecret" | "twoStepPin"

export interface ValidationFailure {
    ok: false
    code: string
    reason: string
    field?: NumberField
    retryable: boolean
}

export interface NumberCredentialsInput {
    wabaId: string
    phoneNumberId: string
    accessToken: string
    appId: string
    appSecret: string
}

export interface NumberSnapshot {
    displayPhoneNumber: string | null
    verifiedName: string | null
    platformType: string | null
    qualidade: string | null
    limiteTier: string | null
    limiteFonte: "numero" | "numero_legado" | "conta" | null
    podeEnviar: boolean | null
    situacao: WhatsAppNumberStatus
    situacaoMotivo: string | null
}

const REQUIRED_TOKEN_SCOPES = ["whatsapp_business_messaging", "whatsapp_business_management"] as const
const MAX_PHONE_NUMBER_PAGES = 10
const CURRENT_LIMIT_FIELD = "whatsapp_business_manager_messaging_limit"
const LEGACY_LIMIT_FIELD = "messaging_limit_tier"
const BASE_PHONE_FIELDS = ["id", "display_phone_number", "verified_name", "quality_rating", "platform_type", "status", "name_status"]
const PHONE_FIELD_SETS = [
    [...BASE_PHONE_FIELDS, CURRENT_LIMIT_FIELD, LEGACY_LIMIT_FIELD, "health_status"],
    [...BASE_PHONE_FIELDS, CURRENT_LIMIT_FIELD, LEGACY_LIMIT_FIELD],
    [...BASE_PHONE_FIELDS, CURRENT_LIMIT_FIELD],
    BASE_PHONE_FIELDS,
]
const WABA_FIELD_SETS = [
    ["id", "name", "account_review_status", CURRENT_LIMIT_FIELD],
    ["id", "name", "account_review_status"],
]

const unavailable = (error: GraphError, what: string): ValidationFailure => ({
    ok: false,
    code: "META_UNAVAILABLE",
    reason: `A Meta não respondeu ao ${what}: ${error.message}`,
    retryable: true,
})

function graphFailure(error: GraphError, code: string, field: NumberField, prefix: string): ValidationFailure {
    if (error.httpStatus === 0 || error.httpStatus >= 500) return unavailable(error, "validar o número")
    if (error.code === 190) return { ok: false, code: "TOKEN_INVALID", reason: `O token é inválido ou expirou: ${error.message}`, field: "accessToken", retryable: false }
    return { ok: false, code, reason: `${prefix}: ${error.details ?? error.message}`, field, retryable: false }
}

interface DebugTokenBody {
    data?: {
        is_valid?: boolean
        app_id?: string
        expires_at?: number
        scopes?: string[]
        granular_scopes?: Array<{ scope?: string; target_ids?: string[] }>
        error?: { message?: string }
    }
}

/** `debug_token` com o app token do número: token válido, do mesmo app, com os escopos do WhatsApp e acesso à WABA. */
export async function checkToken(input: NumberCredentialsInput): Promise<true | ValidationFailure> {
    const result = await graphRequest<DebugTokenBody>("debug_token", {
        query: { input_token: input.accessToken, access_token: `${input.appId}|${input.appSecret}` },
        label: "Validar token",
    })
    if (!result.ok) {
        const appRefusal = result.error.httpStatus >= 400 && result.error.httpStatus < 500 && (result.error.code === 190 || result.error.code === 101)
        if (appRefusal) return { ok: false, code: "APP_CREDENTIALS_INVALID", reason: `A Meta recusou o App ID/App Secret informados (App ID ${input.appId}).`, field: "appSecret", retryable: false }
        if (result.error.httpStatus === 0 || result.error.httpStatus >= 500) return unavailable(result.error, "validar o token")
        return { ok: false, code: "TOKEN_INVALID", reason: `A Meta recusou o token: ${result.error.details ?? result.error.message}`, field: "accessToken", retryable: false }
    }
    const data = result.data.data
    if (!data) return { ok: false, code: "META_UNAVAILABLE", reason: "Resposta inesperada da Meta ao validar o token.", retryable: true }
    if (data.is_valid !== true) {
        const expired = typeof data.expires_at === "number" && data.expires_at > 0 && data.expires_at * 1000 <= Date.now()
        return {
            ok: false,
            code: expired ? "TOKEN_EXPIRED" : "TOKEN_INVALID",
            reason: expired ? "O token expirou." : `O token é inválido${data.error?.message ? `: ${data.error.message}` : "."}`,
            field: "accessToken",
            retryable: false,
        }
    }
    if (data.app_id !== input.appId) {
        return { ok: false, code: "TOKEN_WRONG_APP", reason: `O token foi emitido para outro Meta App. Use um token do app informado (App ID ${input.appId}).`, field: "accessToken", retryable: false }
    }
    const missing = REQUIRED_TOKEN_SCOPES.filter((scope) => !(data.scopes ?? []).includes(scope))
    if (missing.length > 0) return { ok: false, code: "TOKEN_MISSING_SCOPE", reason: `O token não tem as permissões: ${missing.join(", ")}.`, field: "accessToken", retryable: false }
    const targets = data.granular_scopes?.find((scope) => scope.scope === "whatsapp_business_management")?.target_ids
    if (targets && targets.length > 0 && !targets.includes(input.wabaId)) {
        return { ok: false, code: "WABA_NOT_ACCESSIBLE", reason: "O token não tem permissão de gerenciamento sobre a WABA informada.", field: "wabaId", retryable: false }
    }
    return true
}

interface PhoneNumberPage {
    data?: Array<{ id?: string }>
    paging?: { next?: string }
}

export async function phoneNumberBelongsToWaba(input: NumberCredentialsInput): Promise<true | ValidationFailure> {
    let url: string | undefined = `${input.wabaId}/phone_numbers`
    let query: Record<string, string> | undefined = { fields: "id", limit: "100" }
    for (let page = 0; page < MAX_PHONE_NUMBER_PAGES && url; page++) {
        const result: GraphResult<PhoneNumberPage> = await graphRequest<PhoneNumberPage>(url, { token: input.accessToken, query, label: "Listar números da WABA" })
        if (!result.ok) return graphFailure(result.error, "WABA_NOT_ACCESSIBLE", "wabaId", "O token não tem acesso a esta WABA")
        if ((result.data.data ?? []).some((item) => item.id === input.phoneNumberId)) return true
        url = result.data.paging?.next
        query = undefined
    }
    return { ok: false, code: "PHONE_NUMBER_NOT_IN_WABA", reason: "O identificador do número não pertence à WABA informada.", field: "phoneNumberId", retryable: false }
}

export async function subscribeApp(wabaId: string, accessToken: string): Promise<true | ValidationFailure> {
    const result = await graphRequest(`${wabaId}/subscribed_apps`, { method: "POST", token: accessToken, label: "Assinar app na WABA" })
    if (result.ok) return true
    return {
        ok: false,
        code: "APP_SUBSCRIPTION_FAILED",
        reason: `A Meta recusou a assinatura do app na WABA: ${result.error.details ?? result.error.message}`,
        retryable: result.error.httpStatus === 0 || result.error.httpStatus >= 500,
    }
}

/** Lê um nó tentando cada conjunto de campos; troca de conjunto só no erro 100 (campo recusado). */
async function readNode(nodeId: string, token: string, fieldSets: string[][], label: string): Promise<GraphResult<Record<string, unknown>>> {
    let last: GraphResult<Record<string, unknown>> = { ok: false, error: { httpStatus: 0, message: "sem leitura" } }
    for (const [index, fields] of fieldSets.entries()) {
        last = await graphRequest<Record<string, unknown>>(nodeId, { token, query: { fields: fields.join(",") }, label })
        if (last.ok || last.error.code !== 100 || index === fieldSets.length - 1) return last
    }
    return last
}

interface HealthEntity {
    entity_type?: string
    can_send_message?: string
    errors?: Array<{ error_code?: number; error_description?: string }>
}

/** Capacidade de envio pela entidade PHONE_NUMBER do `health_status` (o agregado só sem entidades). */
export function canSendFromHealth(health: unknown): { podeEnviar: boolean | null; motivo: string | null } {
    if (!health || typeof health !== "object") return { podeEnviar: null, motivo: null }
    const value = health as { can_send_message?: string; entities?: HealthEntity[] }
    const phone = value.entities?.find((entity) => entity.entity_type === "PHONE_NUMBER")
    const capability = phone?.can_send_message ?? (value.entities?.length ? undefined : value.can_send_message)
    if (!capability) return { podeEnviar: null, motivo: null }
    const issue = phone?.errors?.[0]
    const blocked = capability === "BLOCKED"
    return { podeEnviar: !blocked, motivo: blocked ? (issue?.error_description ? `${issue.error_description}${issue.error_code ? ` (Meta ${issue.error_code})` : ""}` : "Envio bloqueado pela Meta") : null }
}

const str = (value: unknown) => (typeof value === "string" && value.trim() ? value.trim() : null)

/** Situação exibida: restrita (bloqueio/sinalização), em análise (conta ou número pendente) ou conectada. */
export function situacaoFrom(phone: Record<string, unknown>, waba: Record<string, unknown> | null, podeEnviar: boolean | null): WhatsAppNumberStatus {
    const status = String(phone.status ?? "").toUpperCase()
    if (podeEnviar === false || ["RESTRICTED", "FLAGGED", "BANNED", "DISCONNECTED", "DELETED", "RATE_LIMITED"].includes(status)) return "restrita"
    const review = String(waba?.account_review_status ?? "").toUpperCase()
    if (review === "PENDING" || status === "PENDING" || status === "UNVERIFIED") return "em_analise"
    if (review === "REJECTED") return "restrita"
    return "conectada"
}

/** Número de exibição, situação, qualidade e limite de mensagens (número → número legado → WABA). */
export async function readNumberSnapshot(input: Pick<NumberCredentialsInput, "wabaId" | "phoneNumberId" | "accessToken">): Promise<{ ok: true; snapshot: NumberSnapshot } | ValidationFailure> {
    const phone = await readNode(input.phoneNumberId, input.accessToken, PHONE_FIELD_SETS, "Ler número")
    if (!phone.ok) return graphFailure(phone.error, "PHONE_NUMBER_NOT_ACCESSIBLE", "phoneNumberId", "O token não tem acesso a este número")
    const waba = await readNode(input.wabaId, input.accessToken, WABA_FIELD_SETS, "Ler WABA")
    const wabaData = waba.ok ? waba.data : null
    const health = canSendFromHealth(phone.data.health_status)
    const tierFrom = (value: unknown) => (messagingTierLimit(value) === undefined ? null : String(value))
    const current = tierFrom(phone.data[CURRENT_LIMIT_FIELD])
    const legacy = current ? null : tierFrom(phone.data[LEGACY_LIMIT_FIELD])
    const account = current || legacy ? null : tierFrom(wabaData?.[CURRENT_LIMIT_FIELD])
    const situacao = situacaoFrom(phone.data, wabaData, health.podeEnviar)
    return {
        ok: true,
        snapshot: {
            displayPhoneNumber: str(phone.data.display_phone_number),
            verifiedName: str(phone.data.verified_name),
            platformType: str(phone.data.platform_type),
            qualidade: str(phone.data.quality_rating),
            limiteTier: current ?? legacy ?? account,
            limiteFonte: current ? "numero" : legacy ? "numero_legado" : account ? "conta" : null,
            podeEnviar: health.podeEnviar,
            situacao,
            situacaoMotivo: situacao === "restrita" ? (health.motivo ?? `Situação na Meta: ${String(phone.data.status ?? wabaData?.account_review_status ?? "restrita")}`) : null,
        },
    }
}

// ---------------------------------------------------------------------------
// Registro na Cloud API (AS-7)
// ---------------------------------------------------------------------------

const NUMBER_IN_USE_ON_APP = /whatsapp (business )?(app|application)|in use|being used|consumer/i

export async function registerPhoneNumber(phoneNumberId: string, accessToken: string, pin: string): Promise<true | ValidationFailure> {
    const result = await graphRequest<{ success?: boolean }>(`${phoneNumberId}/register`, {
        method: "POST",
        token: accessToken,
        json: { messaging_product: "whatsapp", pin },
        label: "Registrar número na Cloud API",
    })
    if (result.ok) {
        return result.data.success === false ? { ok: false, code: "CLOUD_API_REGISTRATION_FAILED", reason: "A Meta não confirmou o registro do número na Cloud API.", retryable: true } : true
    }
    const { error } = result
    const code = error.code
    if (error.httpStatus === 0 || error.httpStatus >= 500 || code === 133004) {
        return { ok: false, code: "META_UNAVAILABLE", reason: `A Meta não conseguiu registrar o número agora: ${error.message}`, retryable: true }
    }
    if (code === 133005) return { ok: false, code: "TWO_STEP_PIN_MISMATCH", reason: "O PIN informado não confere com a verificação em duas etapas atual do número.", field: "twoStepPin", retryable: false }
    if (code === 133008 || code === 133009) {
        return { ok: false, code: "TWO_STEP_PIN_LOCKED", reason: "A Meta bloqueou temporariamente novas tentativas de PIN para este número. Aguarde antes de tentar de novo.", field: "twoStepPin", retryable: true }
    }
    if (code === 133006) {
        return { ok: false, code: "PHONE_NUMBER_REVERIFICATION_REQUIRED", reason: "A Meta exige que o número seja verificado de novo (código por SMS ou ligação) antes do registro.", field: "phoneNumberId", retryable: false }
    }
    if (code === 133015 || code === 133016) {
        return { ok: false, code: "REGISTRATION_RATE_LIMITED", reason: "A Meta limitou os registros deste número (no máximo 10 a cada 72 horas). Tente mais tarde.", retryable: true }
    }
    if (NUMBER_IN_USE_ON_APP.test(`${error.details ?? ""} ${error.message}`)) {
        return { ok: false, code: "PHONE_NUMBER_IN_USE_ON_WHATSAPP_APP", reason: "O número está em uso no app WhatsApp de um celular. Remova a conta do app antes de cadastrar o número.", field: "phoneNumberId", retryable: false }
    }
    return { ok: false, code: "CLOUD_API_REGISTRATION_FAILED", reason: `A Meta recusou o registro do número na Cloud API: ${error.details ?? error.message}`, retryable: false }
}
