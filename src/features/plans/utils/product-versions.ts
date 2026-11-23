import type { PlanDto } from "../types"

/**
 * Produtos versionados dos planos no gateway (ZC-23). Módulo PURO.
 *
 * O gateway não deixa editar o preço de um produto: cada plano guarda, por gateway e modo, a referência do
 * produto vigente de cada "vaga de produto" (mensal, anual e vaga adicional) e o histórico das versões
 * anteriores. A versão nasce quando o que o gateway mostra ou cobra muda:
 *
 * - nome do plano ou público → mensal, anual e vaga (o nome e a descrição dos três mudam);
 * - preço mensal → só o mensal; total do ano → só o anual; preço da `vaga_adicional` → só a vaga;
 * - benefícios (exceto o preço da vaga), destaque, padrão, ativo, ordem, limiares e o texto do botão: nada.
 *
 * Preço 0 não tem produto (plano grátis nunca passa pelo gateway; sem preço de vaga, sem produto de vaga).
 */

export type ProductSlot = "mensal" | "anual" | "vaga"
export const PRODUCT_SLOTS: readonly ProductSlot[] = ["mensal", "anual", "vaga"]

export type ProductRefState = "sincronizado" | "pendente" | "falha"

export interface ProductRef {
    productId: string | null
    externalId: string
    versao: number
    nome: string
    descricao: string
    precoCentavos: number
    ciclo: "mensal" | "anual"
    criadoEm: string
    estado: ProductRefState
    motivo?: string | null
    arquivadoEm?: string | null
}

export interface ModeProducts {
    mensal: ProductRef | null
    anual: ProductRef | null
    vaga: ProductRef | null
    historico: ProductRef[]
}

/** `pagamentos[gateway][modo]`. */
export type PlanPayments = Record<string, Record<string, ModeProducts>>

export interface ProductTarget {
    nome: string
    descricao: string
    precoCentavos: number
    ciclo: "mensal" | "anual"
}

const SLOT_LABEL: Record<ProductSlot, string> = { mensal: "Mensal", anual: "Anual", vaga: "Vaga adicional" }

export function toCents(value: number): number {
    return Math.round(value * 100)
}

/** Preço da vaga adicional do plano (R$/mês por usuário); 0 sem a feature. */
export function seatPriceOf(plan: Pick<PlanDto, "beneficios">): number {
    return plan.beneficios.find((benefit) => benefit.feature === "vaga_adicional")?.valor ?? 0
}

/** Produto que o plano pede para a vaga de produto; `null` quando o preço é 0. */
export function productTargetOf(plan: PlanDto, slot: ProductSlot): ProductTarget | null {
    const preco = slot === "mensal" ? plan.precoMensal : slot === "anual" ? plan.precoAnualTotal : seatPriceOf(plan)
    const precoCentavos = toCents(preco)
    if (precoCentavos <= 0) return null
    return {
        nome: `Zaturno — ${plan.nome} (${SLOT_LABEL[slot]})`,
        descricao: plan.publico.trim() || plan.nome,
        precoCentavos,
        ciclo: slot === "anual" ? "anual" : "mensal",
    }
}

export function productExternalId(planoId: string, slot: ProductSlot, versao: number): string {
    return `zaturno-${planoId}-${slot}-v${versao}`
}

function sameTarget(ref: ProductRef, target: ProductTarget): boolean {
    return ref.nome === target.nome && ref.descricao === target.descricao && ref.precoCentavos === target.precoCentavos && ref.ciclo === target.ciclo
}

export function emptyModeProducts(): ModeProducts {
    return { mensal: null, anual: null, vaga: null, historico: [] }
}

function nextVersion(products: ModeProducts, slot: ProductSlot): number {
    const ofSlot = [products[slot], ...products.historico.filter((ref) => ref.externalId.includes(`-${slot}-v`))].filter((ref): ref is ProductRef => ref !== null)
    return ofSlot.reduce((max, ref) => Math.max(max, ref.versao), 0) + 1
}

/**
 * Concilia as referências de um modo com o plano: mantém a referência que ainda confere, cria uma versão nova
 * `pendente` quando algo mudou (a anterior vai para o histórico, ainda sem `arquivadoEm` — quem arquiva no gateway
 * é a sincronização) e tira a referência quando o preço virou 0. Nunca chama o gateway.
 */
export function reconcileModeProducts(plan: PlanDto, current: ModeProducts | null | undefined, now: Date): ModeProducts {
    const products: ModeProducts = current
        ? { mensal: current.mensal ?? null, anual: current.anual ?? null, vaga: current.vaga ?? null, historico: [...(current.historico ?? [])] }
        : emptyModeProducts()
    for (const slot of PRODUCT_SLOTS) {
        const target = productTargetOf(plan, slot)
        const ref = products[slot]
        if (ref && target && sameTarget(ref, target)) continue
        if (ref) products.historico.push(ref)
        if (!target) {
            products[slot] = null
            continue
        }
        const versao = nextVersion({ ...products, [slot]: null }, slot)
        products[slot] = {
            productId: null,
            externalId: productExternalId(plan.id, slot, versao),
            versao,
            ...target,
            criadoEm: now.toISOString(),
            estado: "pendente",
            motivo: null,
            arquivadoEm: null,
        }
    }
    return products
}

/** Concilia todos os gateways/modos dados (os que já existem no plano são sempre incluídos). */
export function reconcilePlanPayments(plan: PlanDto, current: PlanPayments | null | undefined, keys: readonly { gateway: string; modo: string }[], now: Date): PlanPayments {
    const result: PlanPayments = {}
    const all = new Map<string, { gateway: string; modo: string }>()
    for (const [gateway, modes] of Object.entries(current ?? {})) for (const modo of Object.keys(modes ?? {})) all.set(`${gateway}:${modo}`, { gateway, modo })
    for (const key of keys) all.set(`${key.gateway}:${key.modo}`, key)
    for (const { gateway, modo } of all.values()) {
        result[gateway] ??= {}
        result[gateway][modo] = reconcileModeProducts(plan, current?.[gateway]?.[modo], now)
    }
    return result
}

/** As vagas de produto que mudaram de versão (para a auditoria). */
export function changedSlots(before: ModeProducts | null | undefined, after: ModeProducts): ProductSlot[] {
    return PRODUCT_SLOTS.filter((slot) => (before?.[slot]?.externalId ?? null) !== (after[slot]?.externalId ?? null))
}
