import { Types } from "mongoose"
import { dbConnect } from "@/lib/db"
import { Company } from "@/lib/db/models/Company"
import { BillingSubscription } from "@/lib/db/models/BillingSubscription"
import { DomainError } from "@/lib/auth/company-route"
import type { AuthContext } from "@/lib/auth/context"
import { recordAudit } from "@/lib/audit/record"
import { loggerFor } from "@/lib/logger"
import { loadPlansCatalog, toPublicPlan, type PlansCatalog } from "@/features/plans/services/plans-service"
import type { PlanDto } from "@/features/plans/types"
import type { CompanyPlanAdminDto, CompanyPlanCatalogDto, CompanyPlanState, ResolvedCompanyPlan } from "../types"
import type { CompanyPlanUpdateInput } from "../schemas"
import { followDefault, planLimitOf, resolveCompanyPlan } from "../utils/resolve"
import { toCompanyPlanState } from "../utils/state"
import { publishCompanyPlanChanged } from "./plan-events"

/**
 * Plano da empresa (ZC-12): qual plano vale agora, a troca pela administração da plataforma e o estado inicial de uma
 * empresa nova. A leitura corrige (com update condicionado ao que foi lido) o que venceu ou mudou: padrão trocado,
 * plano descontinuado vencido ou empresa anterior à ZC-12.
 */

type Actor = Pick<AuthContext, "userId" | "authId">

export interface CompanyPlanContext {
    catalog: PlansCatalog
    resolved: ResolvedCompanyPlan
}

const SYSTEM_ACTOR = { userId: "system", authId: "system" }

/** Estado inicial de uma empresa nova: segue o padrão a partir da criação. */
export async function initialCompanyPlan(now = new Date()): Promise<CompanyPlanState> {
    try {
        const { planos } = await loadPlansCatalog()
        return followDefault(planos.find((plan) => plan.padrao) ?? null, now)
    } catch (error) {
        loggerFor({ module: "company-plan" }).warn({ err: error }, "[plano] Planos indisponíveis ao criar a empresa; ela segue o padrão na primeira leitura")
        return followDefault(null, now)
    }
}

/** Plano em vigor da empresa (com a correção aplicada). */
export async function getCompanyPlanContext(companyId: string, now = new Date()): Promise<CompanyPlanContext> {
    await dbConnect()
    const [catalog, company] = await Promise.all([loadPlansCatalog(), Company.findById(companyId).select("plano").lean<{ plano?: unknown }>()])
    if (!company) throw new DomainError(404, "Não encontrado")
    const state = toCompanyPlanState(company.plano)
    const resolved = resolveCompanyPlan(state, catalog.planos, now)
    if (resolved.correction) {
        const filter = state ? { _id: companyId, "plano.desde": state.desde, "plano.vigenteId": state.vigenteId } : { _id: companyId, plano: null }
        const result = await Company.updateOne(filter, { $set: { plano: resolved.correction } })
        if (result.modifiedCount > 0) {
            await recordAudit({
                companyId,
                ...SYSTEM_ACTOR,
                entidade: "PlanoEmpresa",
                entidadeId: companyId,
                acao: "ATUALIZAR",
                antes: { plano: state },
                depois: { plano: resolved.correction, motivo: "Ajuste automático do plano" },
            })
            void publishCompanyPlanChanged(companyId)
        } else if (state) {
            // Outra requisição corrigiu antes: relê o que ficou gravado.
            const fresh = await Company.findById(companyId).select("plano").lean<{ plano?: unknown }>()
            const freshState = toCompanyPlanState(fresh?.plano)
            return { catalog, resolved: { ...resolveCompanyPlan(freshState, catalog.planos, now), correction: null } }
        }
    }
    return { catalog, resolved }
}

/** Planos que a empresa pode ver no app: os ativos, mais o atual mesmo descontinuado. */
export async function getCompanyPlanCatalog(companyId: string): Promise<CompanyPlanCatalogDto> {
    const { catalog, resolved } = await getCompanyPlanContext(companyId)
    const planos = catalog.planos.filter((plan) => plan.ativo).map(toPublicPlan)
    const atual = resolved.plano
    if (atual && !planos.some((plan) => plan.id === atual.id)) planos.push(toPublicPlan(atual))
    return { planos, atualId: atual?.id ?? null, textoBotao: catalog.textoBotaoAssinatura }
}

export async function getCompanyPlanAdmin(companyId: string): Promise<CompanyPlanAdminDto> {
    const { catalog, resolved } = await getCompanyPlanContext(companyId)
    const [company, assinatura] = await Promise.all([
        Company.findById(companyId).select("planoSobreposto").lean<{ planoSobreposto?: boolean }>(),
        BillingSubscription.findOne({ companyId, tipo: "plano", vigente: true, estado: { $ne: "encerrada" } })
            .select("planoNome ciclo")
            .lean<{ planoNome: string; ciclo: "mensal" | "anual" }>(),
    ])
    // Gasto com WhatsApp no ciclo (ZC-45): o limite do plano e o consumo corrente, pela mesma regra dos limites.
    const { spendCycleUsage } = await import("@/features/whatsapp/costs/spend-status")
    const gastoUsado = await spendCycleUsage(companyId, resolved.desde).catch(() => null)
    const opcoes = catalog.planos.filter((plan) => plan.ativo || plan.id === resolved.plano?.id).map((plan) => ({ id: plan.id, nome: plan.nome, ativo: plan.ativo }))
    if (resolved.plano && !opcoes.some((plan) => plan.id === resolved.plano?.id)) opcoes.push({ id: resolved.plano.id, nome: resolved.plano.nome, ativo: false })
    return {
        escolhidoId: resolved.escolhidoId,
        cobranca: resolved.cobranca,
        vigente: resolved.plano ? { id: resolved.plano.id, nome: resolved.plano.nome } : null,
        desde: resolved.desde.toISOString(),
        descontinuadoAte: resolved.descontinuadoAte?.toISOString() ?? null,
        opcoes,
        sobreposto: company?.planoSobreposto === true,
        assinatura: assinatura ? { planoNome: assinatura.planoNome, ciclo: assinatura.ciclo } : null,
        gastoWhatsApp: { limite: planLimitOf(resolved.plano, "gasto_whatsapp_mes") ?? null, usado: gastoUsado },
    }
}

/**
 * Escritor ÚNICO de uma troca de plano da empresa (admin, assinatura, fim da assinatura, "Seguir assinatura"): grava o
 * estado (o ciclo recomeça em `next.desde` e o consumo zera), audita `PlanoEmpresa`/`ATUALIZAR` e publica
 * `company-plan-changed`. `sobreposto` grava junto a sobreposição da administração (D17).
 */
export async function writeCompanyPlan(
    companyId: string,
    next: CompanyPlanState,
    before: { escolhidoId: string | null; cobranca: string; vigenteId: string | null },
    actor: Actor,
    options: { motivo?: string; sobreposto?: boolean } = {},
): Promise<void> {
    await dbConnect()
    await Company.updateOne({ _id: companyId }, { $set: { plano: next, ...(options.sobreposto !== undefined ? { planoSobreposto: options.sobreposto } : {}) } })
    await recordAudit({
        companyId,
        userId: actor.userId,
        authId: actor.authId,
        entidade: "PlanoEmpresa",
        entidadeId: companyId,
        acao: "ATUALIZAR",
        antes: { plano: before },
        depois: {
            plano: { escolhidoId: next.escolhidoId, cobranca: next.cobranca, vigenteId: next.vigenteId, desde: next.desde },
            ...(options.sobreposto !== undefined ? { sobreposto: options.sobreposto } : {}),
            ...(options.motivo ? { motivo: options.motivo } : {}),
        },
    })
    loggerFor({ companyId, userId: actor.userId }).info({ plano: next.vigenteId, cobranca: next.cobranca, motivo: options.motivo }, "[plano] Plano da empresa alterado")
    await publishCompanyPlanChanged(companyId)
}

/**
 * Troca manual pela administração da plataforma: reinicia o ciclo e zera o consumo. Auditada. Não chama o gateway e
 * sobrepõe a assinatura (D17) até "Seguir assinatura".
 */
export async function setCompanyPlan(companyId: string, input: CompanyPlanUpdateInput, actor: Actor, now = new Date()): Promise<CompanyPlanAdminDto> {
    if (!Types.ObjectId.isValid(companyId)) throw new DomainError(404, "Não encontrado")
    const { catalog, resolved } = await getCompanyPlanContext(companyId, now)
    const before = { escolhidoId: resolved.escolhidoId, cobranca: resolved.cobranca, vigenteId: resolved.plano?.id ?? null }
    let next: CompanyPlanState
    if (input.planoId === null) {
        next = followDefault(catalog.planos.find((plan) => plan.padrao) ?? null, now)
    } else {
        const plan = catalog.planos.find((item) => item.id === input.planoId)
        if (!plan || !plan.ativo) throw new DomainError(400, "Escolha um plano ativo", "INVALID_PLAN")
        next = { escolhidoId: plan.id, cobranca: input.cobranca, vigenteId: plan.id, desde: now, descontinuado: null }
    }
    if (before.escolhidoId === next.escolhidoId && before.cobranca === next.cobranca && before.vigenteId === next.vigenteId) {
        throw new DomainError(400, "O plano da empresa já é este", "PLAN_UNCHANGED")
    }
    await writeCompanyPlan(companyId, next, before, actor, { sobreposto: true })
    return getCompanyPlanAdmin(companyId)
}

/**
 * Planos para os selos do hub (ZC-12): lidos uma vez por listagem. Nunca lança: com os planos fora do ar, devolve
 * `null` e os cartões ficam sem selo (o hub continua funcionando).
 */
export async function loadPlansForBadges(): Promise<readonly PlanDto[] | null> {
    try {
        return (await loadPlansCatalog()).planos
    } catch (error) {
        loggerFor({ module: "company-plan" }).warn({ err: error }, "[plano] Planos indisponíveis para os selos do hub")
        return null
    }
}
