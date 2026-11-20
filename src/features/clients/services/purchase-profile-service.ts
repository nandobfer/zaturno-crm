import { dbConnect } from "@/lib/db"
import { Company } from "@/lib/db/models/Company"
import { recordAudit } from "@/lib/audit/record"
import type { CompanyContext } from "@/lib/auth/context"
import { loggerFor } from "@/lib/logger"
import { publishCompanyEvent } from "@/lib/pusher/channels"
import { DEFAULT_PURCHASE_PROFILE, PURCHASE_PROFILE_EVENT, type PurchaseProfile } from "../constants"
import type { PurchaseProfileInput } from "../schemas"
import type { PurchaseProfileSettingsDto } from "../types"

const toProfile = (value: PurchaseProfile | null | undefined): PurchaseProfile | null =>
    value
        ? {
              compraFrequente: { ativo: value.compraFrequente.ativo, dias: value.compraFrequente.dias },
              esfriando: { ativo: value.esfriando.ativo },
              novoCliente: { ativo: value.novoCliente.ativo, dias: value.novoCliente.dias },
              toleranciaPct: value.toleranciaPct,
          }
        : null

/** Configuração das tags de perfil de compra da empresa (sem configuração, o padrão: 30 dias, 50%, 90 dias, todas ligadas). */
export async function getPurchaseProfile(companyId: string): Promise<PurchaseProfile> {
    await dbConnect()
    const company = await Company.findById(companyId).select("perfilCompra").lean()
    return toProfile(company?.perfilCompra as PurchaseProfile | null) ?? DEFAULT_PURCHASE_PROFILE
}

export async function getPurchaseProfileSettings(ctx: CompanyContext): Promise<PurchaseProfileSettingsDto> {
    return { padrao: DEFAULT_PURCHASE_PROFILE, empresa: await getPurchaseProfile(ctx.companyId) }
}

/** Grava a configuração (auditada) e avisa em tempo real: lista, ficha e funil recalculam as tags. */
export async function updatePurchaseProfile(ctx: CompanyContext, input: PurchaseProfileInput): Promise<PurchaseProfileSettingsDto> {
    const antes = await getPurchaseProfile(ctx.companyId)
    await Company.updateOne({ _id: ctx.companyId }, { $set: { perfilCompra: input } })
    await recordAudit({ companyId: ctx.companyId, userId: ctx.auth.userId, authId: ctx.auth.authId, entidade: "Empresa", entidadeId: ctx.companyId, acao: "ATUALIZAR", antes: { perfilCompra: antes }, depois: { perfilCompra: input } })
    loggerFor({ companyId: ctx.companyId, userId: ctx.auth.userId }).info({ antes, depois: input }, "[clients] Perfil de compra atualizado")
    await publishCompanyEvent({ companyId: ctx.companyId, filialId: null, event: PURCHASE_PROFILE_EVENT, payload: {} })
    return getPurchaseProfileSettings(ctx)
}
