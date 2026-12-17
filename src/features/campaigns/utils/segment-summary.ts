import { labelOf } from "@/features/funnel/board"
import { PURCHASE_STATUS_LABELS } from "@/features/clients/constants"
import { PURCHASE_RULE_TYPE_LABEL } from "@/features/purchase-history/utils/purchase-rules"
import { FREQUENCY_BAND_LABEL } from "../constants"
import type { PurchaseRuleInput, SegmentInput } from "../schemas"
import { classificadorSegmentParts } from "@/features/classificador/utils/segment-text"
import { unclosedQuoteSentence } from "@/features/unclosed-quotes/utils/unclosed-quotes-text"
import { CLIENT_FIELD_FALLBACK_LABEL, clientFieldValuesText } from "./client-field-filter"

const plural = (count: number, singular: string, pluralForm: string) => `${count.toLocaleString("pt-BR")} ${count === 1 ? singular : pluralForm}`

/** Categorias da regra: "Pneus de carga", "Pneus de carga ou Pneus agrícolas" ou "3 categorias". */
const categoriesText = (categorias: readonly string[]) => (categorias.length <= 2 ? categorias.join(" ou ") : plural(categorias.length, "categoria", "categorias"))

/**
 * Uma regra do filtro "Compra de produtos" em pt-BR (issue #125), ex.: "Comprou PNEU X em 6 meses (mín. 10
 * de algum)", "Não comprou os produtos da campanha em 12 meses" ou, por categoria (#197), "Comprou Pneus de
 * carga em 6 meses (mín. 10 na categoria)". `productName` dá o nome quando há um só produto.
 */
export function purchaseRuleSummary(rule: PurchaseRuleInput, productName?: (id: string) => string | undefined): string {
    const { produtos } = rule
    const alvo =
        "atalho" in produtos
            ? "os produtos da campanha"
            : "categorias" in produtos
              ? categoriesText(produtos.categorias)
              : produtos.productIds.length === 1 && productName?.(produtos.productIds[0]!)
                ? productName(produtos.productIds[0]!)!
                : plural(produtos.productIds.length, "produto", "produtos")
    const deQuem = "categorias" in produtos ? (produtos.categorias.length > 1 ? " nas categorias" : " na categoria") : "atalho" in produtos || produtos.productIds.length > 1 ? " de algum" : ""
    const minimo = rule.tipo === "comprou" && rule.quantidadeMinima ? ` (mín. ${rule.quantidadeMinima.toLocaleString("pt-BR")}${deQuem})` : ""
    return `${PURCHASE_RULE_TYPE_LABEL[rule.tipo]} ${alvo} em ${rule.periodoMeses} meses${minimo}`
}

/** Resumo do segmento em uma linha (ex.: "Todas as filiais · MG, GO · 3 cidades · Lead"). */
export interface SegmentSummaryOptions {
    /** Nome do produto pelo id (regras do filtro "Compra de produtos"). */
    productName?: (id: string) => string | undefined
    /** Classes do Agente Classificador (id → nome); sem elas, os filtros do Classificador não aparecem. */
    classificadorClasses?: ReadonlyMap<string, string>
    /** Nome da coluna do funil da empresa pela chave; sem ele, os nomes de fábrica. */
    stageLabel?: (key: string) => string
    /** Rótulo do campo do cliente pela chave; sem ele, "Campo do cliente". */
    clientFieldLabel?: (chave: string) => string | undefined
}

export function segmentSummary(segment: SegmentInput | undefined, { productName, classificadorClasses, stageLabel = (stage) => labelOf(undefined, stage), clientFieldLabel }: SegmentSummaryOptions = {}): string {
    if (!segment) return ""
    const { filiais, filtros } = segment
    const parts = [filiais === "todas" ? "Todas as filiais" : plural(filiais.length, "filial", "filiais")]
    if (filtros.ufs?.length) parts.push(filtros.ufs.join(", "))
    if (filtros.cidades?.length) parts.push(filtros.cidades.length <= 2 ? filtros.cidades.join(", ") : plural(filtros.cidades.length, "cidade", "cidades"))
    if (filtros.etapas?.length) parts.push(filtros.etapas.map(stageLabel).join(", "))
    for (const campo of filtros.camposCliente ?? []) {
        if (campo.valores.length) parts.push(`${clientFieldLabel?.(campo.chave) ?? CLIENT_FIELD_FALLBACK_LABEL}: ${clientFieldValuesText(campo.valores)}`)
    }
    if (filtros.interesseMin) parts.push(`Interesse ${filtros.interesseMin}+`)
    if (filtros.campanhasAnteriores?.length) parts.push(`Participou de ${plural(filtros.campanhasAnteriores.length, "campanha", "campanhas")}`)
    if (filtros.situacaoCompra?.length) parts.push(filtros.situacaoCompra.map((status) => PURCHASE_STATUS_LABELS[status]).join(", "))
    if (filtros.frequencia?.faixas.length) parts.push(`Frequência (${filtros.frequencia.periodoMeses} meses): ${filtros.frequencia.faixas.map((band) => FREQUENCY_BAND_LABEL[band].toLowerCase()).join(", ")}`)
    for (const rule of filtros.compraProdutos ?? []) parts.push(purchaseRuleSummary(rule, productName))
    if (filtros.produtosComprados?.productIds.length) parts.push(`Comprou ${plural(filtros.produtosComprados.productIds.length, "produto", "produtos")} (${filtros.produtosComprados.meses} meses)`)
    if (filtros.cotacaoNaoFechada) parts.push(unclosedQuoteSentence(filtros.cotacaoNaoFechada, productName))
    if (classificadorClasses) parts.push(...classificadorSegmentParts(filtros.classificador, classificadorClasses))
    if (segment.lista?.clientIds.length) parts.push(`Lista importada: ${plural(segment.lista.clientIds.length, "cliente", "clientes")}`)
    return parts.join(" · ")
}
