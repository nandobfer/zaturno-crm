import { Types } from "mongoose"
import { dbConnect } from "@/lib/db"
import { WhatsAppCostSettings } from "@/lib/db/models/WhatsAppCostSettings"
import { WhatsAppNumber } from "@/lib/db/models/WhatsAppNumber"
import { DomainError } from "@/lib/auth/company-route"
import type { CompanyContext } from "@/lib/auth/context"
import { recordAudit } from "@/lib/audit/record"
import { loggerFor } from "@/lib/logger"
import { publishCompanyEvent } from "@/lib/pusher/channels"
import { WHATSAPP_COSTS_CHANGED_EVENT } from "./constants"
import { WHATSAPP_COST_ALERT_TYPE } from "./keys"
import type { SpendLimitInput } from "./schemas"
import { getSpendOverview, invalidateSpendState, loadSpendSettings } from "./spend-status"
import type { SpendOverviewDto } from "./types"

/**
 * "Definir limite mensal" (ZC-45): grava o limite da empresa ou de um número, cada um com o próprio comportamento ao
 * atingir (R2). Auditado (`LimiteGastoWhatsApp`, antes/depois), avisa as telas (`whatsapp-costs-changed`, payload vazio)
 * e reavalia o alerta de custo na hora. Limite vazio remove o limite daquele nível.
 */

export interface SpendLimitSaveResult {
    limites: SpendOverviewDto
    /** O valor definido já foi ultrapassado no ciclo atual ("Este valor já foi ultrapassado neste mês."). */
    acimaDoConsumo: boolean
}

export async function saveSpendLimit(ctx: CompanyContext, input: SpendLimitInput, now = new Date()): Promise<SpendLimitSaveResult> {
    await dbConnect()
    const companyId = new Types.ObjectId(ctx.companyId)
    if (input.escopo === "numero") {
        const exists = await WhatsAppNumber.exists({ _id: new Types.ObjectId(input.numeroId!), companyId })
        if (!exists) throw new DomainError(404, "Número de WhatsApp não encontrado", "NUMBER_NOT_FOUND")
    }
    const before = await loadSpendSettings(ctx.companyId)
    const value = { limite: input.limite, aoAtingir: input.aoAtingir }
    const $set: Record<string, unknown> = { updatedBy: ctx.auth.userId, updatedAt: now }
    if (input.escopo === "empresa") {
        $set.empresa = value
    } else {
        const others = before.numeros.filter((item) => item.whatsappNumberId !== input.numeroId)
        $set.numeros = [...others, ...(input.limite === null ? [] : [{ whatsappNumberId: input.numeroId!, ...value }])].map((item) => ({ ...item, whatsappNumberId: new Types.ObjectId(item.whatsappNumberId) }))
    }
    await WhatsAppCostSettings.updateOne({ companyId }, { $set, $setOnInsert: { companyId } }, { upsert: true })
    const antes = input.escopo === "empresa" ? before.empresa : (before.numeros.find((item) => item.whatsappNumberId === input.numeroId) ?? { limite: null, aoAtingir: "so_avisar" })
    await recordAudit({
        companyId: ctx.companyId,
        userId: ctx.auth.userId,
        authId: ctx.auth.authId,
        entidade: "LimiteGastoWhatsApp",
        entidadeId: input.escopo === "empresa" ? ctx.companyId : input.numeroId!,
        acao: "ATUALIZAR",
        antes: { escopo: input.escopo, ...antes },
        depois: { escopo: input.escopo, ...value },
    })
    loggerFor({ companyId: ctx.companyId, userId: ctx.auth.userId }).info({ escopo: input.escopo, numeroId: input.numeroId ?? null, limite: input.limite, aoAtingir: input.aoAtingir }, "[whatsapp] Limite mensal de gasto alterado")
    invalidateSpendState(ctx.companyId)
    await publishCompanyEvent({ companyId: ctx.companyId, filialId: null, event: WHATSAPP_COSTS_CHANGED_EVENT, payload: {} }).catch((error: unknown) =>
        loggerFor({ companyId: ctx.companyId }).warn({ err: error }, "[whatsapp] Evento de custos não publicado"),
    )
    const { evaluateAlertType } = await import("@/features/alerts/services/alert-engine")
    await evaluateAlertType(ctx.companyId, WHATSAPP_COST_ALERT_TYPE, now)
    const limites = await getSpendOverview(ctx.companyId, now)
    const consumo = input.escopo === "empresa" ? limites.empresa.consumo : (limites.numeros.find((item) => item.numeroId === input.numeroId)?.consumo ?? 0)
    return { limites, acimaDoConsumo: input.limite !== null && Math.round(consumo * 100) >= Math.round(input.limite * 100) }
}
