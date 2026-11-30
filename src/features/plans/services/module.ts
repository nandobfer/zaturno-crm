import { configurePlanosServer, type PlanosServerOptions, type PlansState, type PlansStore } from "@nandobfer/integracoes/planos/server"
import { dbConnect } from "@/lib/db"
import { PlatformPlans, PLATFORM_PLANS_ID, type IPlatformPlans } from "@/lib/db/models/PlatformPlans"
import { moduleFallbackLogger } from "@/lib/integrations/module-logger"
import { applyPlansChange } from "@/features/company-plan/services/plans-change"
import { DEFAULT_SUBSCRIBE_BUTTON_TEXT } from "@/features/billing/constants"
import { PAYMENT_GATEWAY_IDS } from "@/lib/payments/types"
import { plansUpdateSchema, type PlanThresholds } from "../schemas"
import type { PlanDto, PublicPlanDto } from "../types"
import { normalizeStoredPlans, normalizeThresholds } from "../utils/stored-plans"
import { reconcilePlanPayments, type PlanPayments } from "../utils/product-versions"

/**
 * Injeções do CRM no módulo `@nandobfer/integracoes/planos` (ZC-76): o documento único `platform_plans` (versão otimista
 * do editor), a conversão do formato antigo na leitura, os extras do Zaturno (limiares e texto do botão de assinatura),
 * a conciliação dos produtos do gateway na gravação (nunca chama o gateway: a versão nova nasce `pendente`), a troca do
 * plano padrão nas empresas (`applyPlansChange`) e a auditoria `PlanosPlataforma`.
 */

/** Todos os gateways × modos: a conciliação na gravação deixa cada um com a versão pendente certa. */
const PAYMENT_KEYS = PAYMENT_GATEWAY_IDS.flatMap((gateway) => [
    { gateway, modo: "teste" },
    { gateway, modo: "producao" },
])

export function subscribeTextOf(doc: Pick<IPlatformPlans, "textoBotaoAssinatura"> | null): string {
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

export async function loadPlansDoc(): Promise<IPlatformPlans | null> {
    await dbConnect()
    return PlatformPlans.findById(PLATFORM_PLANS_ID).lean<IPlatformPlans>()
}

/** Estado normalizado (formato antigo convertido; exatamente um padrão; limiares e texto com os padrões). */
export function plansStateOf(doc: IPlatformPlans | null): PlansState<PlanDto> {
    return {
        planos: normalizeStoredPlans(doc?.planos as unknown[] | undefined),
        version: doc?.version ?? 0,
        extras: { limiares: normalizeThresholds(doc?.limiares), textoBotaoAssinatura: subscribeTextOf(doc) },
    }
}

/**
 * Os produtos do gateway (`pagamentos`) são do servidor: recalculados a partir do estado GRAVADO (relido na gravação),
 * nunca do que o editor mandou. Se a sincronização gravou entre a leitura e a escrita (`produtosVersao` mudou), a
 * conciliação é refeita sobre o estado novo (até 3 tentativas).
 */
export const platformPlansStore: PlansStore<PlanDto> = {
    async read() {
        return plansStateOf(await loadPlansDoc())
    },
    async write(next, actorId) {
        const now = new Date()
        const limiares = next.extras.limiares as PlanThresholds
        const textoBotaoAssinatura = next.extras.textoBotaoAssinatura as string | undefined
        let before: IPlatformPlans | null = null
        let applied = false
        for (let attempt = 0; attempt < 3 && !applied; attempt++) {
            before = await loadPlansDoc()
            if ((before?.version ?? 0) !== next.version) return { applied: false, before: plansStateOf(before) }
            const storedPayments = storedPaymentsOf(before)
            const planos = next.planos.map((plan) => ({ ...plan, pagamentos: reconcilePlanPayments(plan, storedPayments.get(plan.id), PAYMENT_KEYS, now) ?? null }))
            const $set = { planos, limiares, ...(textoBotaoAssinatura !== undefined ? { textoBotaoAssinatura } : {}), updatedBy: actorId, updatedAt: now }
            const result = before
                ? await PlatformPlans.updateOne({ _id: PLATFORM_PLANS_ID, version: next.version, produtosVersao: before.produtosVersao ?? { $in: [0, null] } }, { $set, $inc: { version: 1 } })
                : await PlatformPlans.updateOne({ _id: PLATFORM_PLANS_ID }, { $setOnInsert: { ...$set, version: 1, produtosVersao: 0 } }, { upsert: true })
            applied = before ? result.modifiedCount > 0 : result.upsertedCount > 0
            if (!applied && !before) break
        }
        return { applied, before: plansStateOf(before) }
    },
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

export const PLANOS_MODULE_OPTIONS: PlanosServerOptions<PlanDto> = {
    store: platformPlansStore,
    updateSchema: plansUpdateSchema,
    // Mudar o padrão ou descontinuar um plano repercute nas empresas; falha só vai para o log (a gravação já valeu).
    onChanged: (before, after, actorId) => applyPlansChange(before, after, { userId: actorId, authId: actorId }),
    toPublic: toPublicPlan,
    auditEntity: "PlanosPlataforma",
    auditEntityId: PLATFORM_PLANS_ID,
    texts: { defaultPlan: (nome) => `Plano padrão das empresas: ${nome}`, noDefaultPlan: "Nenhum plano padrão: as empresas ficam sem limites" },
    logger: moduleFallbackLogger,
}

// A página pública e `/assinar` leem os planos sem criar a central de integrações.
configurePlanosServer(PLANOS_MODULE_OPTIONS)
