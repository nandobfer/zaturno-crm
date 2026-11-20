import { Types } from "mongoose"
import { dbConnect } from "@/lib/db"
import { User } from "@/lib/db/models/User"
import { UserPreference } from "@/lib/db/models/UserPreference"
import { recordAudit } from "@/lib/audit/record"
import { DomainError } from "@/lib/auth/company-route"
import type { CompanyContext } from "@/lib/auth/context"
import { loggerFor } from "@/lib/logger"
import { normalizePhone } from "@/features/clients/utils/phone"
import type { MyDayPreferencesData } from "../schemas"
import type { MyDayPreferencesDto } from "../types"
import { getMorningSummarySettings } from "./morning-summary-settings-service"

/**
 * Preferências do vendedor no Meu dia (issue #90): "Receber o resumo matinal" (por empresa,
 * `user_preferences.resumoMatinal.receber`; `null` = recebe) e, só para leitura, o celular do perfil
 * (`users.telefone`, editado no "Meu perfil", #298). São sempre de quem está logado: no "visualizar como" o
 * cartão fica somente leitura e a gravação é recusada.
 */

export const viewAsReadOnly = () => new DomainError(403, "Ao visualizar como outra pessoa, as preferências ficam somente leitura.", "VIEW_AS_READ_ONLY")

/** Celular gravado → valor do campo (só o que serve para WhatsApp). */
export const storedCelular = (telefone: string | null | undefined) => {
    const phone = normalizePhone(telefone)
    return phone.whatsappValido ? phone.e164! : ""
}

export async function getMyDayPreferences(ctx: CompanyContext): Promise<MyDayPreferencesDto> {
    await dbConnect()
    const userId = new Types.ObjectId(ctx.auth.userId)
    const [user, preference, settings] = await Promise.all([
        User.findById(userId).select("telefone").lean(),
        UserPreference.findOne({ companyId: new Types.ObjectId(ctx.companyId), userId }).select("resumoMatinal").lean(),
        getMorningSummarySettings(ctx.companyId),
    ])
    return {
        celular: storedCelular(user?.telefone),
        receberResumo: preference?.resumoMatinal?.receber !== false,
        empresa: { ativo: settings.ativo, horario: settings.horario, dias: settings.dias },
        somenteLeitura: ctx.auth.viewAs !== null,
    }
}

export async function saveMyDayPreferences(ctx: CompanyContext, input: MyDayPreferencesData): Promise<MyDayPreferencesDto> {
    if (ctx.auth.viewAs) throw viewAsReadOnly()
    const before = await getMyDayPreferences(ctx)
    if (before.receberResumo === input.receberResumo) return before
    await UserPreference.updateOne(
        { companyId: new Types.ObjectId(ctx.companyId), userId: new Types.ObjectId(ctx.auth.userId) },
        { $set: { resumoMatinal: { receber: input.receberResumo }, updatedAt: new Date() } },
        { upsert: true },
    )
    await recordAudit({
        companyId: ctx.companyId,
        userId: ctx.auth.userId,
        authId: ctx.auth.authId,
        entidade: "Usuario",
        entidadeId: ctx.auth.userId,
        acao: "ATUALIZAR",
        antes: { receberResumo: before.receberResumo },
        depois: { receberResumo: input.receberResumo },
    })
    loggerFor({ companyId: ctx.companyId, userId: ctx.auth.userId }).info({ receberResumo: input.receberResumo }, "[meu-dia] Preferências alteradas")
    return { ...before, receberResumo: input.receberResumo }
}
