import { labelOf } from "@/features/funnel/board"
import { PURCHASE_STATUS_LABELS } from "@/features/clients/constants"
import { classificadorSegmentParts } from "@/features/classificador/utils/segment-text"
import { FREQUENCY_BAND_LABEL } from "../constants"
import type { SegmentInput } from "../schemas"
import { clientFieldFilterKey, hasSellerFilter, type AppliedFilterKey } from "./audience"
import { CLIENT_FIELD_FALLBACK_LABEL, clientFieldOfKey, clientFieldValuesText } from "./client-field-filter"
import { purchasePeriodSummary } from "./purchase-period"
import { purchaseRuleSummary } from "./segment-summary"
import { PURCHASE_RULE_TYPE_LABEL } from "@/features/purchase-history/utils/purchase-rules"
import { UNCLOSED_FILTER_LABEL, unclosedQuoteText } from "@/features/unclosed-quotes/utils/unclosed-quotes-text"

/**
 * Filtros do segmento (#197) — módulo PURO: quais estão preenchidos, em que grupo ficam, o texto de cada
 * um (painel "Filtros aplicados" e resumo do grupo fechado) e como remover um filtro pelo X.
 */

type Filters = SegmentInput["filtros"]

export const FILTER_GROUPS = ["compra", "cotacao", "carteira", "localizacao", "funil", "cliente", "classificador"] as const
export type FilterGroup = (typeof FILTER_GROUPS)[number]

export const FILTER_GROUP_LABEL: Record<FilterGroup, string> = {
    compra: "Compra",
    cotacao: UNCLOSED_FILTER_LABEL,
    carteira: "Carteira e vendedor",
    localizacao: "Localização",
    funil: "Funil e interesse",
    cliente: "Dados do cliente",
    classificador: "Agente Classificador",
}

const plural = (count: number, singular: string, pluralForm: string) => `${count.toLocaleString("pt-BR")} ${count === 1 ? singular : pluralForm}`

/** "R$ 100 mil", "R$ 1,5 mi" ou "R$ 950". */
export function moneyShort(value: number): string {
    if (value >= 1_000_000) return `R$ ${(value / 1_000_000).toLocaleString("pt-BR", { maximumFractionDigits: 1 })} mi`
    if (value >= 1_000) return `R$ ${(value / 1_000).toLocaleString("pt-BR", { maximumFractionDigits: 1 })} mil`
    return value.toLocaleString("pt-BR", { style: "currency", currency: "BRL", maximumFractionDigits: 0 })
}

/** "Acima de R$ 100 mil", "Até R$ 50 mil" ou "R$ 10 mil a R$ 50 mil". */
export function revenueSummary(range: { de: number | null; ate: number | null }): string {
    if (range.de !== null && range.ate !== null) return `${moneyShort(range.de)} a ${moneyShort(range.ate)}`
    if (range.de !== null) return `Acima de ${moneyShort(range.de)}`
    return range.ate !== null ? `Até ${moneyShort(range.ate)}` : ""
}

/** Período com data (campanha) ou atalho relativo (público pronto). */
const periodFilled = (period: Filters["periodoCompra"]) => Boolean(period?.de || period?.atalho)

/** Filtros preenchidos, na ordem dos grupos (cada regra de compra é um filtro). */
export function activeFilterKeys(filtros: Filters | undefined): AppliedFilterKey[] {
    if (!filtros) return []
    const keys: AppliedFilterKey[] = []
    if (filtros.situacaoCompra?.length) keys.push("situacaoCompra")
    if (periodFilled(filtros.periodoCompra)) keys.push("periodoCompra")
    if (filtros.frequencia?.faixas.length) keys.push("frequencia")
    if (filtros.faturamento12m && (filtros.faturamento12m.de !== null || filtros.faturamento12m.ate !== null)) keys.push("faturamento12m")
    filtros.compraProdutos?.forEach((_rule, index) => keys.push(`compraProdutos:${index}`))
    if (filtros.produtosComprados?.productIds.length) keys.push("produtosComprados")
    if (filtros.cotacaoNaoFechada) keys.push("cotacaoNaoFechada")
    if (hasSellerFilter(filtros.carteira)) keys.push("carteira")
    if (filtros.ufs?.length) keys.push("ufs")
    if (filtros.cidades?.length) keys.push("cidades")
    if (filtros.etapas?.length) keys.push("etapas")
    if (filtros.interesseMin) keys.push("interesseMin")
    if (filtros.campanhasAnteriores?.length) keys.push("campanhasAnteriores")
    for (const campo of filtros.camposCliente ?? []) if (campo.valores.length) keys.push(clientFieldFilterKey(campo.chave))
    if (filtros.classificador?.classes?.length || filtros.classificador?.recompra?.length || filtros.classificador?.indicados?.motivos.length) keys.push("classificador")
    return keys
}

export const hasActiveFilters = (filtros: Filters | undefined) => activeFilterKeys(filtros).length > 0

export function filterGroupOf(key: AppliedFilterKey): FilterGroup {
    if (key === "carteira") return "carteira"
    if (key === "cotacaoNaoFechada") return "cotacao"
    if (key === "ufs" || key === "cidades") return "localizacao"
    if (key === "etapas" || key === "interesseMin" || key === "campanhasAnteriores") return "funil"
    if (key === "classificador") return "classificador"
    if (clientFieldOfKey(key) !== null) return "cliente"
    return "compra"
}

/** Remove um filtro (o X do painel); numa regra de compra, só aquela regra. */
export function removeFilter(filtros: Filters, key: AppliedFilterKey): Filters {
    if (key.startsWith("compraProdutos:")) {
        const index = Number(key.split(":")[1])
        const rules = (filtros.compraProdutos ?? []).filter((_rule, position) => position !== index)
        return { ...filtros, compraProdutos: rules.length ? rules : undefined }
    }
    const chave = clientFieldOfKey(key)
    if (chave !== null) {
        const campos = (filtros.camposCliente ?? []).filter((campo) => campo.chave !== chave)
        return { ...filtros, camposCliente: campos.length ? campos : undefined }
    }
    const next = { ...filtros }
    delete next[key as keyof Filters]
    return next
}

export interface FilterTextOptions {
    productName?: (id: string) => string | undefined
    sellerName?: (id: string) => string | undefined
    classificadorClasses?: ReadonlyMap<string, string>
    /** Nome da coluna do funil da empresa pela chave (`useFunnelBoard().labelOf`); sem ele, os nomes de fábrica. */
    stageLabel?: (key: string) => string
    /** Rótulo do campo do cliente pela chave (`useSegmentClientFields`); sem ele, "Campo do cliente". */
    clientFieldLabel?: (chave: string) => string | undefined
}

/** Nome e valor do filtro preenchido (linha do painel "Filtros aplicados"). */
export function filterText(filtros: Filters, key: AppliedFilterKey, { productName, sellerName, classificadorClasses, stageLabel = (stage) => labelOf(undefined, stage), clientFieldLabel }: FilterTextOptions = {}): { label: string; value: string } {
    const chave = clientFieldOfKey(key)
    if (chave !== null) {
        const campo = filtros.camposCliente?.find((item) => item.chave === chave)
        return { label: clientFieldLabel?.(chave) ?? CLIENT_FIELD_FALLBACK_LABEL, value: campo ? clientFieldValuesText(campo.valores) : "" }
    }
    if (key.startsWith("compraProdutos:")) {
        const rule = filtros.compraProdutos?.[Number(key.split(":")[1])]
        if (!rule) return { label: "Compra de produtos", value: "" }
        // "Comprou" / "Não comprou" no rótulo e o resto como valor (ex.: "Pneus agrícolas em 12 meses").
        const label = PURCHASE_RULE_TYPE_LABEL[rule.tipo]
        return { label, value: purchaseRuleSummary(rule, productName).slice(label.length + 1) }
    }
    switch (key) {
        case "situacaoCompra":
            return { label: "Situação", value: (filtros.situacaoCompra ?? []).map((status) => PURCHASE_STATUS_LABELS[status]).join(", ") }
        case "periodoCompra":
            return { label: "Período de compra", value: filtros.periodoCompra ? purchasePeriodSummary(filtros.periodoCompra) : "" }
        case "frequencia":
            return { label: "Frequência média de compra", value: filtros.frequencia ? `${filtros.frequencia.faixas.map((band) => FREQUENCY_BAND_LABEL[band].toLowerCase()).join(", ")} (${filtros.frequencia.periodoMeses} meses)` : "" }
        case "faturamento12m":
            return { label: "Faturamento 12 meses", value: filtros.faturamento12m ? revenueSummary(filtros.faturamento12m) : "" }
        case "produtosComprados":
            return { label: "Comprou o produto", value: filtros.produtosComprados ? `${plural(filtros.produtosComprados.productIds.length, "produto", "produtos")} (${filtros.produtosComprados.meses} meses)` : "" }
        case "cotacaoNaoFechada":
            return { label: UNCLOSED_FILTER_LABEL, value: filtros.cotacaoNaoFechada ? unclosedQuoteText(filtros.cotacaoNaoFechada, productName) : "" }
        case "carteira": {
            const carteira = filtros.carteira
            if (!carteira) return { label: "Carteira e vendedor", value: "" }
            if (!carteira.vendedores.length) return { label: "Carteira e vendedor", value: "Todos os vendedores · sem os clientes sem vendedor" }
            // Até 3 vendedores pelo primeiro nome (ex.: "Ana, Carlos + sem vendedor").
            const firstNames = carteira.vendedores.map((id) => sellerName?.(id)?.split(" ")[0])
            const names = carteira.vendedores.length <= 3 && firstNames.every(Boolean) ? firstNames.join(", ") : plural(carteira.vendedores.length, "vendedor", "vendedores")
            return { label: "Carteira e vendedor", value: `${names}${carteira.incluirBolsao ? " + sem vendedor" : ""}` }
        }
        case "ufs":
            return { label: "UF", value: (filtros.ufs ?? []).join(", ") }
        case "cidades":
            return { label: "Cidades", value: (filtros.cidades ?? []).length <= 2 ? (filtros.cidades ?? []).join(", ") : plural(filtros.cidades!.length, "cidade", "cidades") }
        case "etapas":
            return { label: "Etapa do funil", value: (filtros.etapas ?? []).map(stageLabel).join(", ") }
        case "interesseMin":
            return { label: "Interesse mínimo", value: `A partir de ${filtros.interesseMin}` }
        case "campanhasAnteriores":
            return { label: "Participou da campanha", value: plural(filtros.campanhasAnteriores?.length ?? 0, "campanha", "campanhas") }
        case "classificador":
            return { label: "Agente Classificador", value: classificadorClasses ? classificadorSegmentParts(filtros.classificador, classificadorClasses).join(" · ") : "Filtros do Classificador" }
        default:
            return { label: key, value: "" }
    }
}

const GROUP_DEFAULT: Record<FilterGroup, string> = {
    compra: "Qualquer situação, período e faturamento",
    cotacao: "Desligado: qualquer cliente",
    carteira: "Todos os vendedores",
    localizacao: "Qualquer UF e cidade",
    funil: "Qualquer etapa e interesse",
    cliente: "Qualquer categoria e dado do cliente",
    classificador: "Classe, recompra e indicados",
}

/**
 * Resumo do grupo fechado (ex.: "Inativo · Sem compra desde 01/08/2026") ou o padrão, e quantos filtros
 * estão preenchidos. Na Localização, `filiais` (texto) entra antes ("Todas as filiais · qualquer UF e cidade").
 */
export function groupSummary(filtros: Filters, group: FilterGroup, options: FilterTextOptions & { filiais?: string } = {}): { text: string; count: number } {
    const keys = activeFilterKeys(filtros).filter((key) => filterGroupOf(key) === group)
    const values = keys
        .map((key) => {
            const text = filterText(filtros, key, options)
            if (key.startsWith("compraProdutos:") && text.value) return `${text.label} ${text.value}`
            // Campos do cliente: o rótulo diz de qual campo é a opção ("Categoria: Varejo").
            return clientFieldOfKey(key) !== null && text.value ? `${text.label}: ${text.value}` : text.value
        })
        .filter(Boolean)
    if (group === "localizacao" && options.filiais !== undefined) {
        const filialCount = options.filiais === "Todas as filiais" ? 0 : 1
        return { text: [options.filiais, values.length ? values.join(" · ") : "qualquer UF e cidade"].join(" · "), count: keys.length + filialCount }
    }
    // O Classificador é uma chave só, mas classe, recompra e indicados contam um cada no contador.
    const count = group === "classificador" ? [filtros.classificador?.classes?.length, filtros.classificador?.recompra?.length, filtros.classificador?.indicados?.motivos.length].filter(Boolean).length : keys.length
    return { text: values.length ? values.join(" · ") : GROUP_DEFAULT[group], count }
}

/** "Sem compra registrada" junto com filtros que exigem compra: esses clientes ficam de fora (aviso #197). */
export function noPurchaseConflict(filtros: Filters): boolean {
    if (!filtros.situacaoCompra?.includes("sem_compra")) return false
    return Boolean(
        periodFilled(filtros.periodoCompra) ||
            (filtros.faturamento12m && (filtros.faturamento12m.de !== null || filtros.faturamento12m.ate !== null)) ||
            filtros.compraProdutos?.some((rule) => rule.tipo === "comprou"),
    )
}
