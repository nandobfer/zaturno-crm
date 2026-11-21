import { dbConnect } from "@/lib/db"
import { PlatformPlans, PLATFORM_PLANS_ID, type IPlatformPlans, type PlatformPlanDoc } from "@/lib/db/models/PlatformPlans"
import { DomainError } from "@/lib/auth/company-route"
import type { AuthContext } from "@/lib/auth/context"
import { recordAudit } from "@/lib/audit/record"
import { loggerFor } from "@/lib/logger"
import { integrationChannel } from "@/lib/pusher/channel-names"
import { publishToChannels } from "@/lib/pusher/channels"
import { PLANS_UPDATED_EVENT } from "../constants"
import type { PlansUpdateInput } from "../schemas"
import type { PlanDto, PlansSettingsDto, PublicPlanDto } from "../types"

/**
 * Planos da página inicial (integração "Planos", ZC-9). Recurso GLOBAL (sem empresa). Toda gravação é auditada
 * (`PlanosPlataforma`) e avisa o card aberto por outras pessoas em `private-integration-planos`.
 */

type Actor = Pick<AuthContext, "userId" | "authId">

const log = () => loggerFor({ module: "plans" })

const CONFLICT_MESSAGE = "Os planos foram alterados por outra pessoa. Recarregue e revise antes de salvar."

function toDto(plan: PlatformPlanDoc): PlanDto {
    return {
        id: plan.id,
        nome: plan.nome,
        publico: plan.publico ?? "",
        preco: plan.preco,
        periodo: plan.periodo,
        beneficios: [...(plan.beneficios ?? [])],
        destaque: Boolean(plan.destaque),
        ativo: plan.ativo !== false,
    }
}

async function loadDoc(): Promise<IPlatformPlans | null> {
    await dbConnect()
    return PlatformPlans.findById(PLATFORM_PLANS_ID).lean<IPlatformPlans>()
}

export async function getPlansSettings(): Promise<PlansSettingsDto> {
    const doc = await loadDoc()
    return { planos: (doc?.planos ?? []).map(toDto), version: doc?.version ?? 0 }
}

/** Planos ativos, na ordem salva, para a página pública. Nunca lança: banco fora do ar = seção Planos oculta. */
export async function getPublicPlans(): Promise<PublicPlanDto[]> {
    try {
        const doc = await loadDoc()
        return (doc?.planos ?? [])
            .map(toDto)
            .filter((plan) => plan.ativo)
            .map((plan) => ({ id: plan.id, nome: plan.nome, publico: plan.publico, preco: plan.preco, periodo: plan.periodo, beneficios: plan.beneficios, destaque: plan.destaque }))
    } catch (error) {
        log().warn({ err: error instanceof Error ? error.message : error }, "[plans] Planos indisponíveis; a seção Planos fica oculta")
        return []
    }
}

/** Troca a lista inteira. Versão otimista: 409 quando outra pessoa salvou antes. Publica só quando gravou. */
export async function updatePlans(input: PlansUpdateInput, actor: Actor): Promise<PlansSettingsDto> {
    const before = await loadDoc()
    const currentVersion = before?.version ?? 0
    if (currentVersion !== input.version) throw new DomainError(409, CONFLICT_MESSAGE, "VERSION_CONFLICT")
    const $set = { planos: input.planos, updatedBy: actor.userId, updatedAt: new Date() }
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
        antes: { planos: (before?.planos ?? []).map(toDto) },
        depois: { planos: input.planos },
    })
    log().info({ by: actor.userId, planos: input.planos.length }, "[plans] Planos atualizados")
    try {
        await publishToChannels([integrationChannel("planos")], PLANS_UPDATED_EVENT, { version })
    } catch (error) {
        log().warn({ err: error }, "[plans] Falha ao avisar a mudança dos planos em tempo real")
    }
    return { planos: input.planos, version }
}
