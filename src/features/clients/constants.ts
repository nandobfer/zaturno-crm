import type { ScreenTab } from "@/features/layout/tabs/screen-tabs"

/**
 * Situação de COMPRA do cliente (não é status do cadastro), pela última compra conhecida do ERP e pela
 * regra da filial do cliente (sem regra própria, a da empresa; sem nenhuma, `DEFAULT_PURCHASE_WINDOW`):
 * comprou até `ativoMeses` atrás (`ativo`), até `inativoMeses` atrás (`em_risco`), antes disso (`inativo`)
 * ou sem compra registrada (`sem_compra` — cadastro manual/planilha, prospect).
 */
export const PURCHASE_STATUSES = ["ativo", "em_risco", "inativo", "sem_compra"] as const
export type PurchaseStatus = (typeof PURCHASE_STATUSES)[number]

export const PURCHASE_STATUS_LABELS: Record<PurchaseStatus, string> = {
    ativo: "Ativo",
    em_risco: "Em risco",
    inativo: "Inativo",
    sem_compra: "Sem compra registrada",
}

/**
 * Prazos da situação de compra, em meses (`ativoMeses` <= `inativoMeses`). Prazos iguais = sem a faixa
 * "Em risco": um corte só, ativo até X e inativo depois de X (a faixa entre os dois fica vazia).
 */
export interface PurchaseWindow {
    ativoMeses: number
    inativoMeses: number
}

/** Empresa que não configurou: ativo até 6 meses, inativo depois de 12 (issue #4). */
export const DEFAULT_PURCHASE_WINDOW: PurchaseWindow = { ativoMeses: 6, inativoMeses: 12 }
export const PURCHASE_WINDOW_MAX_MONTHS = 48

export const monthsLabel = (n: number) => `${n} ${n === 1 ? "mês" : "meses"}`

export const hasRiskBand = (window: PurchaseWindow) => window.inativoMeses > window.ativoMeses

/** "ativo até 6 meses, inativo depois de 12 meses"; sem a faixa "Em risco", "ativo até 6 meses, inativo depois disso". */
export function purchaseWindowText(window: PurchaseWindow): string {
    return `ativo até ${monthsLabel(window.ativoMeses)}, inativo depois ${hasRiskBand(window) ? `de ${monthsLabel(window.inativoMeses)}` : "disso"}`
}

/** `now` menos `months` meses (fronteira das faixas: comprou nesse dia ainda conta como dentro). */
export function monthsBefore(months: number, now: Date = new Date()): Date {
    const date = new Date(now)
    date.setMonth(date.getMonth() - months)
    return date
}

export function purchaseStatus(ultimaCompraEm: Date | string | null | undefined, window: PurchaseWindow, now: Date = new Date()): PurchaseStatus {
    if (!ultimaCompraEm) return "sem_compra"
    const date = new Date(ultimaCompraEm)
    if (date >= monthsBefore(window.ativoMeses, now)) return "ativo"
    if (date >= monthsBefore(window.inativoMeses, now)) return "em_risco"
    return "inativo"
}

/** Condição em `ultimaCompraEm` de cada situação (filtro da lista). */
export function purchaseStatusCondition(status: PurchaseStatus, window: PurchaseWindow, now: Date = new Date()): unknown {
    const ativo = monthsBefore(window.ativoMeses, now)
    const inativo = monthsBefore(window.inativoMeses, now)
    if (status === "ativo") return { $gte: ativo }
    if (status === "em_risco") return { $gte: inativo, $lt: ativo }
    if (status === "inativo") return { $lt: inativo }
    return null
}

/** Tempo real: a regra da situação de compra mudou (empresa ou filial) → lista, ficha e o card refazem. */
export const PURCHASE_STATUS_EVENT = "purchase-status-updated"

/**
 * Tags de perfil de compra (issue #4), calculadas na hora — nada é gravado como tag. Usam a frequência média
 * de compra (dias, `crm.clientes-campos-v6`), a última e a primeira compra do cliente e a configuração da
 * empresa (`PurchaseProfile`):
 * - `compra_frequente`: frequência de 12 meses até N dias **e** no ritmo (última compra dentro da frequência
 *   + a tolerância);
 * - `esfriando`: ainda `ativo` pela situação de compra, mas passou da frequência (12 meses; sem ela, 24) + a
 *   tolerância sem comprar;
 * - `novo_cliente`: primeira compra há até N dias.
 */
export const PURCHASE_TAGS = ["compra_frequente", "esfriando", "novo_cliente"] as const
export type PurchaseTag = (typeof PURCHASE_TAGS)[number]

export const PURCHASE_TAG_LABELS: Record<PurchaseTag, string> = {
    compra_frequente: "Compra frequente",
    esfriando: "Esfriando",
    novo_cliente: "Novo cliente",
}

/** Configuração das tags da empresa (cartão "Perfil de compra"); a tolerância vale para "no ritmo" e "esfriando". */
export interface PurchaseProfile {
    compraFrequente: { ativo: boolean; dias: number }
    esfriando: { ativo: boolean }
    novoCliente: { ativo: boolean; dias: number }
    toleranciaPct: number
}

export const DEFAULT_PURCHASE_PROFILE: PurchaseProfile = {
    compraFrequente: { ativo: true, dias: 30 },
    esfriando: { ativo: true },
    novoCliente: { ativo: true, dias: 90 },
    toleranciaPct: 50,
}

export const PURCHASE_PROFILE_LIMITS = {
    frequenteDias: { min: 1, max: 180 },
    toleranciaPct: { min: 10, max: 200 },
    novoDias: { min: 7, max: 365 },
} as const

/** O que as tags olham no cliente. */
export interface PurchaseFacts {
    status: PurchaseStatus
    ultimaCompraEm: Date | string | null | undefined
    primeiraCompraEm: Date | string | null | undefined
    frequencia12m: number | null | undefined
    frequencia24m: number | null | undefined
}

const DAY_MS = 86_400_000
const daysSince = (date: Date | string, now: Date) => (now.getTime() - new Date(date).getTime()) / DAY_MS
const isFrequency = (value: number | null | undefined): value is number => typeof value === "number" && value > 0

export function purchaseTags(facts: PurchaseFacts, profile: PurchaseProfile, now: Date = new Date()): PurchaseTag[] {
    const tags: PurchaseTag[] = []
    const factor = 1 + profile.toleranciaPct / 100
    const sinceLast = facts.ultimaCompraEm ? daysSince(facts.ultimaCompraEm, now) : null
    const f12 = facts.frequencia12m
    if (profile.compraFrequente.ativo && isFrequency(f12) && f12 <= profile.compraFrequente.dias && sinceLast !== null && sinceLast <= f12 * factor) tags.push("compra_frequente")
    const rhythm = isFrequency(f12) ? f12 : facts.frequencia24m
    if (profile.esfriando.ativo && facts.status === "ativo" && isFrequency(rhythm) && sinceLast !== null && sinceLast > rhythm * factor) tags.push("esfriando")
    if (profile.novoCliente.ativo && facts.primeiraCompraEm && daysSince(facts.primeiraCompraEm, now) <= profile.novoCliente.dias) tags.push("novo_cliente")
    return tags
}

/**
 * Condição Mongo de cada tag (filtro da lista), a mesma regra de `purchaseTags`. `ativo` é a condição da
 * situação "ativo" (regra da filial de cada cliente). Tag desligada → `null` (não entra no filtro).
 */
export function purchaseTagCondition(tag: PurchaseTag, profile: PurchaseProfile, ativo: Record<string, unknown>, now: Date = new Date()): Record<string, unknown> | null {
    const span = (field: string) => ({ $multiply: [field, (1 + profile.toleranciaPct / 100) * DAY_MS] })
    if (tag === "compra_frequente") {
        if (!profile.compraFrequente.ativo) return null
        return {
            frequenciaCompra12mDias: { $gt: 0, $lte: profile.compraFrequente.dias },
            $expr: { $gte: ["$ultimaCompraEm", { $subtract: [now, span("$frequenciaCompra12mDias")] }] },
        }
    }
    if (tag === "esfriando") {
        if (!profile.esfriando.ativo) return null
        const rhythm = { $cond: [{ $gt: ["$frequenciaCompra12mDias", 0] }, "$frequenciaCompra12mDias", "$frequenciaCompra24mDias"] }
        return {
            $and: [
                ativo,
                // Ausente/nulo fica abaixo de qualquer número na ordem do BSON: `$gt 0` descarta quem não tem ritmo.
                { $expr: { $let: { vars: { f: rhythm }, in: { $and: [{ $gt: ["$$f", 0] }, { $lt: ["$ultimaCompraEm", { $subtract: [now, span("$$f")] }] }] } } } },
            ],
        }
    }
    if (!profile.novoCliente.ativo) return null
    return { primeiraCompraEm: { $gte: new Date(now.getTime() - profile.novoCliente.dias * DAY_MS) } }
}

/** Tempo real: a configuração do perfil de compra mudou → lista, ficha, funil e o card refazem. */
export const PURCHASE_PROFILE_EVENT = "purchase-profile-updated"

/** Abas da página do cliente, cada uma no caminho (`/{empresa}/clientes/{id}/historico`, ZC-27). */
export const CLIENT_PAGE_SCREEN_TABS = [
    { id: "visao-geral", label: "Visão geral" },
    { id: "historico", label: "Cotações e propostas", permissoes: ["proposals.view", "quotes.view"] },
] as const satisfies readonly ScreenTab[]
export const CLIENT_PAGE_TABS = CLIENT_PAGE_SCREEN_TABS.map((tab) => tab.id)
export type ClientPageTab = (typeof CLIENT_PAGE_SCREEN_TABS)[number]["id"]
