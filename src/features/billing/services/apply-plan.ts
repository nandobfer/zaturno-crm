import { Types } from "mongoose"
import { DomainError } from "@/lib/auth/company-route"
import { dbConnect } from "@/lib/db"
import { BillingSubscription } from "@/lib/db/models/BillingSubscription"
import { Company } from "@/lib/db/models/Company"
import { getCompanyPlanAdmin, getCompanyPlanContext, writeCompanyPlan } from "@/features/company-plan/services/company-plan-service"
import type { CompanyPlanAdminDto, CompanyPlanState } from "@/features/company-plan/types"
import { followDefault } from "@/features/company-plan/utils/resolve"
import type { PlanBilling } from "@/features/company-plan/utils/cycle"

/**
 * Plano da empresa a partir da cobrança (ZC-23). Passa sempre pelo escritor único do plano (`writeCompanyPlan`:
 * auditoria `PlanoEmpresa` e `company-plan-changed`). Com a sobreposição da administração (D17), a cobrança não
 * mexe no plano — ela vale nas renovações e depois do fim da assinatura, até "Seguir assinatura".
 */

export const SYSTEM_ACTOR = { userId: "system", authId: "system" }

type Actor = { userId: string; authId: string }

async function isOverridden(companyId: string): Promise<boolean> {
    await dbConnect()
    const company = await Company.findById(companyId).select("planoSobreposto").lean<{ planoSobreposto?: boolean }>()
    return company?.planoSobreposto === true
}

async function currentState(companyId: string, now: Date) {
    const { catalog, resolved } = await getCompanyPlanContext(companyId, now)
    return { catalog, resolved, before: { escolhidoId: resolved.escolhidoId, cobranca: resolved.cobranca, vigenteId: resolved.plano?.id ?? null } }
}

/**
 * Aplica o plano assinado: o ciclo recomeça na data do pagamento (`desde`) e o consumo zera. Devolve `false` quando a
 * sobreposição da administração está ativa (nada muda).
 */
export async function applySubscribedPlan(
    companyId: string,
    input: { planoId: string; ciclo: PlanBilling; desde: Date },
    motivo: string,
    actor: Actor = SYSTEM_ACTOR,
): Promise<boolean> {
    if (await isOverridden(companyId)) return false
    const { before } = await currentState(companyId, input.desde)
    const next: CompanyPlanState = { escolhidoId: input.planoId, cobranca: input.ciclo, vigenteId: input.planoId, desde: input.desde, descontinuado: null }
    await writeCompanyPlan(companyId, next, before, actor, { motivo })
    return true
}

/** Fim do acesso da assinatura do plano: volta ao plano padrão (ciclo novo agora), salvo sobreposição. */
export async function endSubscribedPlan(companyId: string, now: Date, motivo: string): Promise<boolean> {
    if (await isOverridden(companyId)) return false
    const { catalog, before } = await currentState(companyId, now)
    const next = followDefault(catalog.planos.find((plan) => plan.padrao) ?? null, now)
    if (before.escolhidoId === null && before.vigenteId === next.vigenteId) return false
    await writeCompanyPlan(companyId, next, before, SYSTEM_ACTOR, { motivo })
    return true
}

/** "Seguir assinatura" (administração): tira a sobreposição e aplica o plano assinado, ou o padrão sem assinatura. */
export async function followSubscription(companyId: string, actor: Actor, now = new Date()): Promise<CompanyPlanAdminDto> {
    if (!Types.ObjectId.isValid(companyId)) throw new DomainError(404, "Não encontrado")
    await dbConnect()
    const company = await Company.findById(companyId).select("planoSobreposto").lean<{ planoSobreposto?: boolean }>()
    if (!company) throw new DomainError(404, "Não encontrado")
    if (company.planoSobreposto !== true) throw new DomainError(400, "O plano da empresa já segue a assinatura", "PLAN_UNCHANGED")
    const { catalog, before } = await currentState(companyId, now)
    const sub = await BillingSubscription.findOne({
        companyId: new Types.ObjectId(companyId),
        tipo: "plano",
        vigente: true,
        $or: [{ estado: { $in: ["ativa", "em_retentativa"] } }, { estado: "cancelada", acessoAte: { $gt: now } }],
    }).lean()
    const next: CompanyPlanState = sub
        ? { escolhidoId: sub.planoId, cobranca: sub.ciclo, vigenteId: sub.planoId, desde: sub.periodoInicio, descontinuado: null }
        : followDefault(catalog.planos.find((plan) => plan.padrao) ?? null, now)
    await writeCompanyPlan(companyId, next, before, actor, { motivo: "Seguir assinatura", sobreposto: false })
    return getCompanyPlanAdmin(companyId)
}
