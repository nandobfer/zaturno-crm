import { normalizeText } from "@/lib/constants/ufs"
import { PURCHASE_STATUSES, type PurchaseStatus } from "@/features/clients/constants"
import { matchesPurchaseRule, type ClientPurchases, type ResolvedPurchaseRule } from "@/features/purchase-history/utils/purchase-rules"
import { frequencyBand, type FrequencyBand } from "../constants"
import { NO_CLASS, type IndicationReason, type RepurchaseStatus } from "@/features/classificador/constants"
import { matchesLastPurchase, type PurchasePeriod } from "./purchase-period"
import type { UnclosedQuoteFilter } from "@/features/unclosed-quotes/schemas"

/**
 * Público da campanha e régua de exclusão: cada cliente é contado só no PRIMEIRO motivo,
 * na ordem fora das filiais → fora da lista importada → fora dos filtros → sem WhatsApp válido →
 * opt-out → tirados à mão (#197). Opt-out e sem WhatsApp são sempre excluídos. Com lista importada, o
 * público fica restrito a ela (e ainda precisa passar nas filiais e filtros). Contatos NÃO
 * identificados nunca entram.
 *
 * Além da régua, a avaliação conta (#197): quantos clientes cada filtro preenchido tira do público
 * (público sem o filtro − público com todos), o público por situação de compra, quantos clientes cada
 * opção da situação traria com os demais filtros e o público por vendedor.
 */

export interface AudienceSegment {
    filiais: string[] | "todas"
    filtros: {
        cidades?: string[]
        ufs?: string[]
        etapas?: string[]
        interesseMin?: number | null
        campanhasAnteriores?: string[]
        situacaoCompra?: PurchaseStatus[]
        frequencia?: { periodoMeses: 12 | 24; faixas: FrequencyBand[] } | null
        /** Agente Classificador (o serviço tira estes filtros quando ele está desligado). */
        classificador?: { classes?: string[]; recompra?: RepurchaseStatus[]; indicados?: { motivos: IndicationReason[] } | null } | null
        /** Comprou o produto nos últimos N meses: o serviço resolve em `AudienceClient.comprouProduto`. */
        produtosComprados?: { productIds: string[]; meses: number } | null
        /** Período de compra; "Comprou entre" é resolvido pelo serviço em `AudienceClient.comprouNoPeriodo`. */
        periodoCompra?: PurchasePeriod | null
        /** Faturamento de 12 meses (R$). */
        faturamento12m?: { de: number | null; ate: number | null } | null
        /** Vendedores (nenhum = todos) e Bolsão. */
        carteira?: { vendedores: string[]; incluirBolsao: boolean } | null
        /** Cotação não fechada: o serviço resolve em `AudienceClient.cotacaoNaoFechada`. Ligado = objeto. */
        cotacaoNaoFechada?: UnclosedQuoteFilter | null
        /** Campos de lista do cliente (ZC-87): o serviço resolve em `AudienceClient.camposCliente`. */
        camposCliente?: Array<{ chave: string; valores: string[] }>
    }
    lista?: { clientIds: string[] } | null
    /** Clientes tirados à mão (#197). */
    excluidos?: string[]
    /**
     * Regras do filtro "Compra de produtos" já resolvidas (o atalho vira os produtos da campanha),
     * com as compras em `AudienceClient.compras`. Ausente = sem filtro (ou histórico indisponível).
     */
    regrasCompra?: ResolvedPurchaseRule[] | null
}

export interface AudienceClient {
    id: string
    /** `null` quando a empresa não possui filiais: só entra em segmentos de "todas" as filiais. */
    filialId: string | null
    cidade: string
    uf: string
    optOut: boolean
    contatos: Array<{ id: string; whatsappValido: boolean }>
    etapa: string | null
    interesse: number | null
    campanhas: string[]
    /** Situação de compra pela regra do cadastro (filial do cliente ou empresa). */
    situacaoCompra: PurchaseStatus
    frequencia12m: number | null
    frequencia24m: number | null
    /** Dono do cliente; `null` = Bolsão. */
    vendedorId?: string | null
    /** Faturamento de 12 meses da Importância do cliente (`null` = ainda não calculado). */
    faturamento12m?: number | null
    /** Dia (`yyyy-MM-dd`, Brasília) da última compra. */
    ultimaCompra?: string | null
    /** Compras por período e produto nas filiais do segmento (só quando o segmento tem regras de compra). */
    compras?: ClientPurchases
    /** "Comprou entre": comprou nos meses do período, nas filiais do segmento (`undefined` sem o filtro). */
    comprouNoPeriodo?: boolean
    /** Classe, nota, recompra e motivo de indicação do Classificador (`undefined` com ele desligado). */
    classificador?: { classeId: string | null; nota: number | null; recompra: RepurchaseStatus; motivo: IndicationReason | null }
    /** Resultado do filtro "Comprou o produto" (`undefined` sem o filtro). */
    comprouProduto?: boolean
    /** Cliente com cotação não fechada que atende aos recortes (`undefined` sem o filtro). */
    cotacaoNaoFechada?: boolean
    /** Por chave do campo: o cliente tem alguma das opções do filtro (`undefined` sem o filtro). */
    camposCliente?: Record<string, boolean>
}

export type ExclusionReason = "foraFiliais" | "foraLista" | "foraFiltros" | "semWhatsapp" | "optOut" | "tiradosMao"

export const EXCLUSION_ORDER: readonly ExclusionReason[] = ["foraFiliais", "foraLista", "foraFiltros", "semWhatsapp", "optOut", "tiradosMao"]

/** Filtro preenchido, como o painel mostra: cada regra de compra é uma linha (`compraProdutos:0`). */
export type AppliedFilterKey = Exclude<keyof AudienceSegment["filtros"], "compraProdutos" | "camposCliente"> | `compraProdutos:${number}` | `camposCliente:${string}`

/** Chave do painel de um campo do cliente (cada campo é uma linha em "Filtros aplicados"). */
export const clientFieldFilterKey = (chave: string): AppliedFilterKey => `camposCliente:${chave}`

export interface AudienceResult {
    clientes: number
    contatos: number
    exclusoes: Record<ExclusionReason, number>
    incluidos: AudienceClient[]
    /**
     * Todo o segmento: quem passa nas filiais, na lista e nos filtros, inclusive quem fica fora do
     * envio (sem WhatsApp ou opt-out). Base da Demanda prevista (issue #125).
     */
    noSegmento: AudienceClient[]
    /** Quem estaria no público se não fosse tirado à mão, mais os incluídos (lista "Clientes do público"). */
    elegiveis: AudienceClient[]
    /** Clientes que cada filtro preenchido tira do público (público sem ele − público com todos). */
    porFiltro: Partial<Record<AppliedFilterKey, number>>
    /** Público por situação de compra. */
    porSituacao: Record<PurchaseStatus, number>
    /** Clientes que cada opção da situação de compra traria, com os demais filtros. */
    situacaoOpcoes: Record<PurchaseStatus, number>
    /** Clientes do público por vendedor com os demais filtros (`null` = sem vendedor, o Bolsão). */
    porVendedor: Map<string | null, number>
}

const norm = normalizeText

const emptyStatusCount = (): Record<PurchaseStatus, number> => Object.fromEntries(PURCHASE_STATUSES.map((status) => [status, 0])) as Record<PurchaseStatus, number>

/** A regra "Período de compra" está preenchida o bastante para filtrar. */
export const hasPurchasePeriod = (period: PurchasePeriod | null | undefined): period is PurchasePeriod => Boolean(period?.de)

/** O filtro "Carteira e vendedor" restringe algo (vendedores escolhidos ou Bolsão desmarcado). */
export const hasSellerFilter = (carteira: AudienceSegment["filtros"]["carteira"]): carteira is NonNullable<AudienceSegment["filtros"]["carteira"]> =>
    Boolean(carteira && (carteira.vendedores.length || !carteira.incluirBolsao))

/** Filtros que o cliente NÃO atende (vazio = atende a todos). */
export function failingFilters(client: AudienceClient, filtros: AudienceSegment["filtros"], regrasCompra: AudienceSegment["regrasCompra"]): AppliedFilterKey[] {
    const failing: AppliedFilterKey[] = []
    regrasCompra?.forEach((rule, index) => {
        if (!matchesPurchaseRule(client.compras, rule)) failing.push(`compraProdutos:${index}`)
    })
    if (filtros.cidades?.length && !filtros.cidades.map(norm).includes(norm(client.cidade))) failing.push("cidades")
    if (filtros.ufs?.length && !filtros.ufs.includes(client.uf.toUpperCase())) failing.push("ufs")
    if (filtros.etapas?.length && (!client.etapa || !filtros.etapas.includes(client.etapa))) failing.push("etapas")
    for (const campo of filtros.camposCliente ?? []) {
        if (campo.valores.length && client.camposCliente?.[campo.chave] !== true) failing.push(clientFieldFilterKey(campo.chave))
    }
    if (filtros.interesseMin !== null && filtros.interesseMin !== undefined && filtros.interesseMin > 0 && (client.interesse ?? 0) < filtros.interesseMin) failing.push("interesseMin")
    if (filtros.campanhasAnteriores?.length && !client.campanhas.some((id) => filtros.campanhasAnteriores!.includes(id))) failing.push("campanhasAnteriores")
    if (filtros.situacaoCompra?.length && !filtros.situacaoCompra.includes(client.situacaoCompra)) failing.push("situacaoCompra")
    if (filtros.frequencia?.faixas.length) {
        const dias = filtros.frequencia.periodoMeses === 24 ? client.frequencia24m : client.frequencia12m
        if (!filtros.frequencia.faixas.includes(frequencyBand(dias))) failing.push("frequencia")
    }
    if (filtros.produtosComprados?.productIds.length && client.comprouProduto !== true) failing.push("produtosComprados")
    if (hasPurchasePeriod(filtros.periodoCompra) && !matchesPeriod(client, filtros.periodoCompra)) failing.push("periodoCompra")
    if (filtros.faturamento12m && !matchesRevenue(client.faturamento12m, filtros.faturamento12m)) failing.push("faturamento12m")
    if (hasSellerFilter(filtros.carteira) && !matchesSeller(client.vendedorId ?? null, filtros.carteira)) failing.push("carteira")
    if (!matchesClassificador(client, filtros.classificador)) failing.push("classificador")
    if (filtros.cotacaoNaoFechada && client.cotacaoNaoFechada !== true) failing.push("cotacaoNaoFechada")
    return failing
}

/** "Comprou entre" vem resolvido pelo serviço; os outros dois usam a última compra do cliente. */
function matchesPeriod(client: AudienceClient, period: PurchasePeriod): boolean {
    if (period.modo === "comprou_entre") return client.comprouNoPeriodo === true
    return matchesLastPurchase(period, client.ultimaCompra ?? null)
}

/** Sem faturamento (zero ou não calculado) nunca entra: sem compra não tem o que medir. */
function matchesRevenue(value: number | null | undefined, range: { de: number | null; ate: number | null }): boolean {
    if (!value || value <= 0) return false
    if (range.de !== null && value < range.de) return false
    if (range.ate !== null && value > range.ate) return false
    return true
}

function matchesSeller(vendedorId: string | null, carteira: { vendedores: string[]; incluirBolsao: boolean }): boolean {
    if (!vendedorId) return carteira.incluirBolsao
    return carteira.vendedores.length === 0 || carteira.vendedores.includes(vendedorId)
}

/** Classe (com "Sem classe"), recompra e indicados pelos motivos escolhidos. */
function matchesClassificador(client: AudienceClient, filtros: AudienceSegment["filtros"]["classificador"]): boolean {
    if (!filtros) return true
    const info = client.classificador
    if (filtros.classes?.length && !filtros.classes.includes(info?.classeId ?? NO_CLASS)) return false
    if (filtros.recompra?.length && !filtros.recompra.includes(info?.recompra ?? "sem_ciclo")) return false
    if (filtros.indicados?.motivos.length && (!info?.motivo || !filtros.indicados.motivos.includes(info.motivo))) return false
    return true
}

interface EvaluationSets {
    list: ReadonlySet<string> | null
    excluidos: ReadonlySet<string>
}

const setsOf = (segment: AudienceSegment): EvaluationSets => ({
    list: segment.lista?.clientIds.length ? new Set(segment.lista.clientIds) : null,
    excluidos: new Set(segment.excluidos ?? []),
})

const outsideBranches = (client: AudienceClient, segment: AudienceSegment) => segment.filiais !== "todas" && (!client.filialId || !segment.filiais.includes(client.filialId))
const hasWhatsapp = (client: AudienceClient) => client.contatos.some((contact) => contact.whatsappValido)

/** Motivo depois dos filtros (sem WhatsApp, opt-out, tirado à mão); `null` = entra. */
function deliveryReason(client: AudienceClient, excluidos: ReadonlySet<string>): ExclusionReason | null {
    if (!hasWhatsapp(client)) return "semWhatsapp"
    if (client.optOut) return "optOut"
    if (excluidos.has(client.id)) return "tiradosMao"
    return null
}

export function exclusionReason(client: AudienceClient, segment: AudienceSegment, sets: EvaluationSets = setsOf(segment)): ExclusionReason | null {
    if (outsideBranches(client, segment)) return "foraFiliais"
    if (sets.list && !sets.list.has(client.id)) return "foraLista"
    if (failingFilters(client, segment.filtros, segment.regrasCompra).length) return "foraFiltros"
    return deliveryReason(client, sets.excluidos)
}

export function evaluateAudience(clients: readonly AudienceClient[], segment: AudienceSegment): AudienceResult {
    const exclusoes: Record<ExclusionReason, number> = { foraFiliais: 0, foraLista: 0, foraFiltros: 0, semWhatsapp: 0, optOut: 0, tiradosMao: 0 }
    const incluidos: AudienceClient[] = []
    const noSegmento: AudienceClient[] = []
    const elegiveis: AudienceClient[] = []
    const porFiltro: Partial<Record<AppliedFilterKey, number>> = {}
    const porSituacao = emptyStatusCount()
    const situacaoOpcoes = emptyStatusCount()
    const porVendedor = new Map<string | null, number>()
    const sets = setsOf(segment)
    for (const client of clients) {
        if (outsideBranches(client, segment)) {
            exclusoes.foraFiliais += 1
            continue
        }
        if (sets.list && !sets.list.has(client.id)) {
            exclusoes.foraLista += 1
            continue
        }
        const failing = failingFilters(client, segment.filtros, segment.regrasCompra)
        const delivery = deliveryReason(client, sets.excluidos)
        // Contagens "com os demais filtros": o cliente entraria se não fosse este filtro.
        if (!delivery) {
            if (failing.length === 1) porFiltro[failing[0]!] = (porFiltro[failing[0]!] ?? 0) + 1
            if (failing.every((key) => key === "situacaoCompra")) situacaoOpcoes[client.situacaoCompra] += 1
            if (failing.every((key) => key === "carteira")) porVendedor.set(client.vendedorId ?? null, (porVendedor.get(client.vendedorId ?? null) ?? 0) + 1)
        }
        if (failing.length) {
            exclusoes.foraFiltros += 1
            continue
        }
        if (delivery !== "tiradosMao") noSegmento.push(client)
        if (delivery === null || delivery === "tiradosMao") elegiveis.push(client)
        if (delivery) {
            exclusoes[delivery] += 1
            continue
        }
        incluidos.push(client)
        porSituacao[client.situacaoCompra] += 1
    }
    for (const key of Object.keys(porFiltro) as AppliedFilterKey[]) if (!porFiltro[key]) delete porFiltro[key]
    return {
        clientes: incluidos.length,
        contatos: incluidos.reduce((sum, client) => sum + client.contatos.filter((contact) => contact.whatsappValido).length, 0),
        exclusoes,
        incluidos,
        noSegmento,
        elegiveis,
        porFiltro,
        porSituacao,
        situacaoOpcoes,
        porVendedor,
    }
}
