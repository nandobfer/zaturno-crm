import { DomainError } from "@/lib/auth/company-route"
import { loggerFor } from "@/lib/logger"
import { PLAN_LIMIT_REACHED } from "@/features/company-plan/constants"
import { PlanLimitError } from "@/features/company-plan/services/plan-limits"
import { SPEND_LIMIT_MESSAGES, WHATSAPP_SPEND_LIMIT, type SendOrigin } from "./constants"
import { WHATSAPP_SPEND_FEATURE } from "./keys"
import { blocksSend, type PayloadKind } from "./spend-level"
import { spendDecisionState } from "./spend-status"
import { findWebInstanceDoc } from "../numbers/directory"

async function isWhatsAppWebNumber(companyId: string, numberId: string | null): Promise<boolean> {
    return Boolean(numberId) && (await findWebInstanceDoc(companyId, numberId, { includeRemoved: true })) !== null
}

/**
 * Guarda de envio pelos limites de gasto (ZC-45). Decisão ÚNICA para `sendOutbound` e para as conferências prévias
 * (atendimento, campanhas): a ação efetiva do número (ou da empresa) contra a origem e o tipo do envio.
 * Falha ao ler o estado nega o envio com recusa neutra e repetível (`WHATSAPP_SPEND_UNAVAILABLE`), sem o erro interno.
 */

export const WHATSAPP_SPEND_UNAVAILABLE = "WHATSAPP_SPEND_UNAVAILABLE"
export const SPEND_UNAVAILABLE_MESSAGE = "Não foi possível conferir o limite de gasto com WhatsApp agora. Tente novamente em instantes."

export type SpendGuardResult =
    | { allowed: true }
    | { allowed: false; code: typeof PLAN_LIMIT_REACHED | typeof WHATSAPP_SPEND_LIMIT | typeof WHATSAPP_SPEND_UNAVAILABLE; message: string; retryable: boolean; plan?: { nome: string; limite: number; consumo: number } }

export interface SpendGuardInput {
    companyId: string
    whatsappNumberId: string | null
    origem: SendOrigin
    payload: PayloadKind
    now?: Date
}

const cents = (reais: number) => Math.round(reais * 100)

export async function checkSpendGuard(input: SpendGuardInput): Promise<SpendGuardResult> {
    if (input.payload === "reaction") return { allowed: true }
    try {
        // R2 (dono, 25/11/2026): envio pelo WhatsApp Web não tem custo da Meta — nenhum limite de gasto (empresa, número
        // ou o `gasto_whatsapp_mes` do plano) o bloqueia.
        if (await isWhatsAppWebNumber(input.companyId, input.whatsappNumberId)) return { allowed: true }
        const state = await spendDecisionState(input.companyId, input.now)
        const scoped = state.forNumber(input.whatsappNumberId)
        if (!blocksSend(scoped.acaoEfetiva, input.origem, input.payload)) return { allowed: true }
        const plano = state.plano.limite
        if (plano !== null && cents(state.empresa.consumo) >= cents(plano)) {
            const nome = state.plano.nome ?? ""
            return { allowed: false, code: PLAN_LIMIT_REACHED, message: new PlanLimitError({ feature: WHATSAPP_SPEND_FEATURE, plano: nome, limite: plano, necessario: 0, saldo: 0 }, false).message, retryable: false, plan: { nome, limite: plano, consumo: state.empresa.consumo } }
        }
        const numberBlocks = scoped.escopo === "numero" && scoped.limites.numero !== null && cents(scoped.consumo) >= cents(scoped.limites.numero) && blocksSend(scoped.aoAtingir, input.origem, input.payload)
        return { allowed: false, code: WHATSAPP_SPEND_LIMIT, message: numberBlocks ? SPEND_LIMIT_MESSAGES.numero : SPEND_LIMIT_MESSAGES.empresa, retryable: false }
    } catch (error) {
        loggerFor({ companyId: input.companyId }).error({ err: error, origem: input.origem }, "[whatsapp] Limite de gasto não pôde ser conferido: envio negado")
        return { allowed: false, code: WHATSAPP_SPEND_UNAVAILABLE, message: SPEND_UNAVAILABLE_MESSAGE, retryable: true }
    }
}

/** Conferência prévia das rotas (atendimento, campanhas): 409 com o texto do limite; no plano, `PLAN_LIMIT_REACHED`. */
export async function assertSpendAllows(input: SpendGuardInput): Promise<void> {
    const result = await checkSpendGuard(input)
    if (result.allowed) return
    if (result.code === PLAN_LIMIT_REACHED && result.plan) {
        throw new PlanLimitError({ feature: WHATSAPP_SPEND_FEATURE, plano: result.plan.nome, limite: result.plan.limite, necessario: 0, saldo: Math.max(0, result.plan.limite - result.plan.consumo) }, false)
    }
    throw new DomainError(result.code === WHATSAPP_SPEND_UNAVAILABLE ? 503 : 409, result.message, result.code)
}
