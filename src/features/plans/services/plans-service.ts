import { dbConnect } from "@/lib/db"
import { PlatformPlans, PLATFORM_PLANS_ID, type IPlatformPlans } from "@/lib/db/models/PlatformPlans"
import { DomainError } from "@/lib/auth/company-route"
import type { AuthContext } from "@/lib/auth/context"
import { recordAudit } from "@/lib/audit/record"
import { loggerFor } from "@/lib/logger"
import { integrationChannel } from "@/lib/pusher/channel-names"
import { publishToChannels } from "@/lib/pusher/channels"
import { applyPlansChange } from "@/features/company-plan/services/plans-change"
import { PLANS_UPDATED_EVENT } from "../constants"
import type { PlanThresholds, PlansUpdateInput } from "../schemas"
import type { PlanDto, PlansSettingsDto, PublicPlanDto } from "../types"
import { normalizeStoredPlans, normalizeThresholds } from "../utils/stored-plans"

/**
 * Planos da plataforma (integração "Planos", ZC-9/ZC-12). Recurso GLOBAL (sem empresa). Toda gravação é auditada
 * (`PlanosPlataforma`) e avisa o card aberto por outras pessoas em `private-integration-planos`. Mudar o padrão ou
 * descontinuar um plano repercute nas empresas (`applyPlansChange`).
 */

type Actor = Pick<AuthContext, "userId" | "authId">

const log = () => loggerFor({ module: "plans" })

const CONFLICT_MESSAGE = "Os planos foram alterados por outra pessoa. Recarregue e revise antes de salvar."

export interface PlansCatalog {
    planos: PlanDto[]
    limiares: PlanThresholds
    version: number
}

async function loadDoc(): Promise<IPlatformPlans | null> {
    await dbConnect()
    return PlatformPlans.findById(PLATFORM_PLANS_ID).lean<IPlatformPlans>()
}

/** Planos e limiares já normalizados (formato antigo convertido na leitura; exatamente um padrão). */
export async function loadPlansCatalog(): Promise<PlansCatalog> {
    const doc = await loadDoc()
    return { planos: normalizeStoredPlans(doc?.planos as unknown[] | undefined), limiares: normalizeThresholds(doc?.limiares), version: doc?.version ?? 0 }
}

export async function getPlansSettings(): Promise<PlansSettingsDto> {
    return loadPlansCatalog()
}

export function toPublicPlan(plan: PlanDto): PublicPlanDto {
    return {
        id: plan.id,
        nome: plan.nome,
        publico: plan.publico,
        precoMensal: plan.precoMensal,
        precoAnualMensal: plan.precoAnualMensal,
        precoAnualTotal: plan.precoAnualTotal,
        beneficios: plan.beneficios.map((benefit) => ({ ...benefit })),
        destaque: plan.destaque,
    }
}

/** Planos ativos, na ordem salva, para a página pública. Nunca lança: banco fora do ar = seção Planos oculta. */
export async function getPublicPlans(): Promise<PublicPlanDto[]> {
    try {
        const { planos } = await loadPlansCatalog()
        return planos.filter((plan) => plan.ativo).map(toPublicPlan)
    } catch (error) {
        log().warn({ err: error instanceof Error ? error.message : error }, "[plans] Planos indisponíveis; a seção Planos fica oculta")
        return []
    }
}

/** Troca a lista inteira e os limiares. Versão otimista: 409 quando outra pessoa salvou antes. Publica só quando gravou. */
export async function updatePlans(input: PlansUpdateInput, actor: Actor): Promise<PlansSettingsDto> {
    const before = await loadDoc()
    const currentVersion = before?.version ?? 0
    if (currentVersion !== input.version) throw new DomainError(409, CONFLICT_MESSAGE, "VERSION_CONFLICT")
    const beforePlans = normalizeStoredPlans(before?.planos as unknown[] | undefined)
    const beforeThresholds = normalizeThresholds(before?.limiares)
    const $set = { planos: input.planos, limiares: input.limiares, updatedBy: actor.userId, updatedAt: new Date() }
    const result = before
        ? await PlatformPlans.updateOne({ _id: PLATFORM_PLANS_ID, version: input.version }, { $set, $inc: { version: 1 } })
        : await PlatformPlans.updateOne({ _id: PLATFORM_PLANS_ID }, { $setOnInsert: { ...$set, version: 1 } }, { upsert: true })
    const applied = before ? result.modifiedCount > 0 : result.upsertedCount > 0
    if (!applied) throw new DomainError(409, CONFLICT_MESSAGE, "VERSION_CONFLICT")

    const version = currentVersion + 1
    await recordAudit({
        userId: actor.userId,
        authId: actor.authId,
        entidade: "PlanosPlataforma",
        entidadeId: PLATFORM_PLANS_ID,
        acao: "ATUALIZAR",
        antes: { planos: beforePlans, limiares: beforeThresholds },
        depois: { planos: input.planos, limiares: input.limiares },
    })
    log().info({ by: actor.userId, planos: input.planos.length }, "[plans] Planos atualizados")
    try {
        await applyPlansChange(beforePlans, input.planos, actor)
    } catch (error) {
        log().error({ err: error instanceof Error ? error.message : error }, "[plans] Falha ao aplicar a mudança dos planos às empresas")
    }
    try {
        await publishToChannels([integrationChannel("planos")], PLANS_UPDATED_EVENT, { version })
    } catch (error) {
        log().warn({ err: error }, "[plans] Falha ao avisar a mudança dos planos em tempo real")
    }
    return { planos: input.planos, limiares: input.limiares, version }
}
