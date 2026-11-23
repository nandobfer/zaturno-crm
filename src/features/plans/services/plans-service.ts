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
import { reconcilePlanPayments, type PlanPayments } from "../utils/product-versions"
import { DEFAULT_SUBSCRIBE_BUTTON_TEXT } from "@/features/billing/constants"
import { PAYMENT_GATEWAY_IDS } from "@/lib/payments/types"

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
    textoBotaoAssinatura: string
    version: number
}

/** Todos os gateways × modos: a conciliação na gravação deixa cada um com a versão pendente certa. */
const PAYMENT_KEYS = PAYMENT_GATEWAY_IDS.flatMap((gateway) => [
    { gateway, modo: "teste" },
    { gateway, modo: "producao" },
])

function subscribeTextOf(doc: IPlatformPlans | null): string {
    return doc?.textoBotaoAssinatura?.trim() || DEFAULT_SUBSCRIBE_BUTTON_TEXT
}

/** Produtos de cada plano no gateway (campo do servidor), por id do plano. */
export function storedPaymentsOf(doc: Pick<IPlatformPlans, "planos"> | null): Map<string, PlanPayments> {
    const map = new Map<string, PlanPayments>()
    for (const raw of (doc?.planos ?? []) as unknown as Record<string, unknown>[]) {
        if (raw && typeof raw.id === "string" && raw.pagamentos && typeof raw.pagamentos === "object") map.set(raw.id, raw.pagamentos as PlanPayments)
    }
    return map
}

async function loadDoc(): Promise<IPlatformPlans | null> {
    await dbConnect()
    return PlatformPlans.findById(PLATFORM_PLANS_ID).lean<IPlatformPlans>()
}

/** Planos e limiares já normalizados (formato antigo convertido na leitura; exatamente um padrão). */
export async function loadPlansCatalog(): Promise<PlansCatalog> {
    const doc = await loadDoc()
    return {
        planos: normalizeStoredPlans(doc?.planos as unknown[] | undefined),
        limiares: normalizeThresholds(doc?.limiares),
        textoBotaoAssinatura: subscribeTextOf(doc),
        version: doc?.version ?? 0,
    }
}

/** Planos com os produtos do gateway (sincronização e checkout). */
export async function loadPlansWithProducts(): Promise<{ catalog: PlansCatalog; payments: Map<string, PlanPayments>; produtosVersao: number }> {
    const doc = await loadDoc()
    return {
        catalog: {
            planos: normalizeStoredPlans(doc?.planos as unknown[] | undefined),
            limiares: normalizeThresholds(doc?.limiares),
            textoBotaoAssinatura: subscribeTextOf(doc),
            version: doc?.version ?? 0,
        },
        payments: storedPaymentsOf(doc),
        produtosVersao: doc?.produtosVersao ?? 0,
    }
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

/**
 * Troca a lista inteira e os limiares. Versão otimista: 409 quando outra pessoa salvou antes. Publica só quando gravou.
 *
 * Os produtos do gateway (`pagamentos`) são do servidor: recalculados aqui a partir do estado GRAVADO (relido na
 * gravação), nunca do que o editor mandou. Salvar nunca chama o gateway — a versão nova nasce `pendente` e quem cria o
 * produto é a sincronização (botão "Sincronizar produtos" ou o primeiro checkout). Se a sincronização gravou entre a
 * leitura e a escrita (`produtosVersao` mudou), a conciliação é refeita sobre o estado novo.
 */
export async function updatePlans(input: PlansUpdateInput, actor: Actor): Promise<PlansSettingsDto> {
    const now = new Date()
    let before: IPlatformPlans | null = null
    let applied = false
    let nextPayments = new Map<string, PlanPayments>()
    for (let attempt = 0; attempt < 3 && !applied; attempt++) {
        before = await loadDoc()
        const currentVersion = before?.version ?? 0
        if (currentVersion !== input.version) throw new DomainError(409, CONFLICT_MESSAGE, "VERSION_CONFLICT")
        const storedPayments = storedPaymentsOf(before)
        nextPayments = new Map(input.planos.map((plan) => [plan.id, reconcilePlanPayments(plan, storedPayments.get(plan.id), PAYMENT_KEYS, now)]))
        const planos = input.planos.map((plan) => ({ ...plan, pagamentos: nextPayments.get(plan.id) ?? null }))
        const $set = {
            planos,
            limiares: input.limiares,
            ...(input.textoBotaoAssinatura !== undefined ? { textoBotaoAssinatura: input.textoBotaoAssinatura } : {}),
            updatedBy: actor.userId,
            updatedAt: now,
        }
        const result = before
            ? await PlatformPlans.updateOne(
                  { _id: PLATFORM_PLANS_ID, version: input.version, produtosVersao: before.produtosVersao ?? { $in: [0, null] } },
                  { $set, $inc: { version: 1 } },
              )
            : await PlatformPlans.updateOne({ _id: PLATFORM_PLANS_ID }, { $setOnInsert: { ...$set, version: 1, produtosVersao: 0 } }, { upsert: true })
        applied = before ? result.modifiedCount > 0 : result.upsertedCount > 0
        if (!applied && !before) break
    }
    if (!applied) throw new DomainError(409, CONFLICT_MESSAGE, "VERSION_CONFLICT")

    const beforePlans = normalizeStoredPlans(before?.planos as unknown[] | undefined)
    const beforeThresholds = normalizeThresholds(before?.limiares)
    const textoBotaoAssinatura = input.textoBotaoAssinatura ?? subscribeTextOf(before)
    const version = (before?.version ?? 0) + 1
    await recordAudit({
        userId: actor.userId,
        authId: actor.authId,
        entidade: "PlanosPlataforma",
        entidadeId: PLATFORM_PLANS_ID,
        acao: "ATUALIZAR",
        antes: { planos: beforePlans, limiares: beforeThresholds, textoBotaoAssinatura: subscribeTextOf(before) },
        depois: { planos: input.planos, limiares: input.limiares, textoBotaoAssinatura },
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
    return { planos: input.planos, limiares: input.limiares, textoBotaoAssinatura, version }
}
