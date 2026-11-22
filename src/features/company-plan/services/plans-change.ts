import type { Types } from "mongoose"
import { Company } from "@/lib/db/models/Company"
import { recordAudit } from "@/lib/audit/record"
import { loggerFor } from "@/lib/logger"
import type { AuthContext } from "@/lib/auth/context"
import type { PlanDto } from "@/features/plans/types"
import type { CompanyPlanState } from "../types"
import { billingWindow } from "../utils/cycle"
import { followDefault } from "../utils/resolve"
import { publishCompanyPlanChanged } from "./plan-events"

type Actor = Pick<AuthContext, "userId" | "authId">

const log = () => loggerFor({ module: "company-plan" })

type StoredCompany = { _id: Types.ObjectId; plano?: CompanyPlanState | null }

async function auditCompanyPlan(companyId: string, antes: unknown, depois: unknown, actor: Actor, motivo: string) {
    await recordAudit({
        companyId,
        userId: actor.userId,
        authId: actor.authId,
        entidade: "PlanoEmpresa",
        entidadeId: companyId,
        acao: "ATUALIZAR",
        antes: { plano: antes },
        depois: { plano: depois, motivo },
    })
}

/**
 * Repercute nas empresas a gravação dos planos (ZC-12), depois de persistida e auditada:
 * - padrão mudou: toda empresa que segue o padrão passa ao novo, com ciclo novo a partir de agora;
 * - plano escolhido desativado ou excluído: a empresa guarda o retrato e o fim da vigência (depois volta ao padrão);
 * - plano reativado: o aviso de descontinuado some.
 * A leitura (`resolveCompanyPlan`) aplica as mesmas regras se esta etapa falhar.
 */
export async function applyPlansChange(before: readonly PlanDto[], after: readonly PlanDto[], actor: Actor, now = new Date()): Promise<void> {
    const beforeDefault = before.find((plan) => plan.padrao)?.id ?? null
    const afterDefault = after.find((plan) => plan.padrao) ?? null
    const touched = new Set<string>()

    if (afterDefault && afterDefault.id !== beforeDefault) {
        // `plano.escolhidoId: null` também casa a empresa sem o campo `plano` (anterior à ZC-12).
        const filter = { "plano.escolhidoId": null }
        const followers = await Company.find(filter).select("_id plano").lean<StoredCompany[]>()
        const next = followDefault(afterDefault, now)
        if (followers.length > 0) await Company.updateMany({ _id: { $in: followers.map((company) => company._id) } }, { $set: { plano: next } })
        for (const company of followers) {
            const id = String(company._id)
            touched.add(id)
            await auditCompanyPlan(id, company.plano ?? null, next, actor, "Plano padrão alterado")
        }
        log().info({ by: actor.userId, padrao: afterDefault.id, empresas: followers.length }, "[plano] Empresas que seguem o padrão passaram ao novo padrão")
    }

    const afterById = new Map(after.map((plan) => [plan.id, plan]))
    for (const plan of before) {
        const current = afterById.get(plan.id)
        const discontinued = plan.ativo && (!current || !current.ativo)
        const reactivated = !plan.ativo && current?.ativo
        if (!discontinued && !reactivated) continue
        const companies = await Company.find({ "plano.vigenteId": plan.id, "plano.escolhidoId": { $ne: null } })
            .select("_id plano")
            .lean<StoredCompany[]>()
        for (const company of companies) {
            const state = company.plano
            if (!state) continue
            const id = String(company._id)
            if (discontinued && !state.descontinuado) {
                const ate = billingWindow(new Date(state.desde), state.cobranca, now).fim
                const descontinuado = { plano: plan, ate }
                await Company.updateOne({ _id: company._id, "plano.vigenteId": plan.id }, { $set: { "plano.descontinuado": descontinuado } })
                await auditCompanyPlan(id, state, { ...state, descontinuado: { ate } }, actor, "Plano descontinuado")
                touched.add(id)
            } else if (reactivated && state.descontinuado) {
                await Company.updateOne({ _id: company._id, "plano.vigenteId": plan.id }, { $set: { "plano.descontinuado": null } })
                await auditCompanyPlan(id, state, { ...state, descontinuado: null }, actor, "Plano reativado")
                touched.add(id)
            }
        }
    }

    await Promise.all([...touched].map((id) => publishCompanyPlanChanged(id)))
}
