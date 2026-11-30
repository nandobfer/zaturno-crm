import { getPlansSettings as getModulePlansSettings, getPublicPlans as getModulePublicPlans, updatePlans as updateModulePlans } from "@nandobfer/integracoes/planos/server"
import type { AuthContext } from "@/lib/auth/context"
import type { PlanThresholds, PlansUpdateInput } from "../schemas"
import type { PlanDto, PlansSettingsDto, PublicPlanDto } from "../types"
import { loadPlansDoc, plansStateOf, storedPaymentsOf, toPublicPlan } from "./module"
import type { PlanPayments } from "../utils/product-versions"

/**
 * Planos da plataforma (integração "Planos", ZC-9/ZC-12; módulo `/planos` da biblioteca desde a ZC-76). Recurso GLOBAL
 * (sem empresa). A gravação, a auditoria (`PlanosPlataforma`), o aviso em `private-integration-planos` e a lista
 * pública são do módulo, com as injeções do CRM em `./module.ts`; aqui ficam as leituras que a cobrança usa.
 */

type Actor = Pick<AuthContext, "userId" | "authId">

export { storedPaymentsOf, toPublicPlan }

export interface PlansCatalog {
    planos: PlanDto[]
    limiares: PlanThresholds
    textoBotaoAssinatura: string
    version: number
}

function catalogOf(state: ReturnType<typeof plansStateOf>): PlansCatalog {
    return { planos: state.planos, limiares: state.extras.limiares as PlanThresholds, textoBotaoAssinatura: state.extras.textoBotaoAssinatura as string, version: state.version }
}

/** Planos e limiares já normalizados (formato antigo convertido na leitura; exatamente um padrão). */
export async function loadPlansCatalog(): Promise<PlansCatalog> {
    return catalogOf(plansStateOf(await loadPlansDoc()))
}

/** Planos com os produtos do gateway (sincronização e checkout). */
export async function loadPlansWithProducts(): Promise<{ catalog: PlansCatalog; payments: Map<string, PlanPayments>; produtosVersao: number }> {
    const doc = await loadPlansDoc()
    return { catalog: catalogOf(plansStateOf(doc)), payments: storedPaymentsOf(doc), produtosVersao: doc?.produtosVersao ?? 0 }
}

export async function getPlansSettings(): Promise<PlansSettingsDto> {
    return getModulePlansSettings<PlanDto, Omit<PlansSettingsDto, "planos" | "version">>()
}

/** Planos ativos, na ordem salva, para a página pública. Nunca lança: banco fora do ar = seção Planos oculta. */
export async function getPublicPlans(): Promise<PublicPlanDto[]> {
    return getModulePublicPlans<PublicPlanDto>()
}

/** Troca a lista inteira e os limiares (409 quando outra pessoa salvou antes). */
export async function updatePlans(input: PlansUpdateInput, actor: Actor): Promise<PlansSettingsDto> {
    return (await updateModulePlans<PlanDto>(input as PlansUpdateInput & Record<string, unknown>, actor.userId)) as unknown as PlansSettingsDto
}
