import { UFS } from "@/lib/constants/ufs"
import { lineFor, type OfferLine } from "@/features/offers/lines"
import { normalizeHeader, normalizeText, parseSheetNumber } from "@/features/spreadsheet-import/utils/spreadsheet"
import { ALL_UFS, BASE_CONDITION, type ProductPriceEntry } from "./pricing"
import { PRICE_POSITIVE_MESSAGE } from "./price-rules"
import type { PriceImportBody } from "./schemas"
import type { PriceImportRowDto, PriceImportSheetDto, PriceImportTotals } from "./types"

/**
 * Importação da tabela de preços. Puro: o serviço busca condições, produtos e
 * ofertas e esta regra classifica cada aba e cada linha.
 *
 * - Uma aba por UF: a UF é o início do nome ("RS - TAB_OFC_ OUT_26" → RS); "TODAS" = Todas as UFs.
 * - Colunas: SKU ou CAI, Descrição (conferência) e uma por condição (pelo nome ou pela chave).
 *   O resto (custo, markup, preço mínimo…) é ignorado e nunca gravado.
 * - A tabela substitui o preço da UF a partir do dia escolhido: célula vazia = sem preço naquela
 *   condição; condição SEM coluna na planilha mantém o preço atual da UF (uma condição nova
 *   da empresa não some com planilhas antigas).
 * - À vista 0 = grátis (ZC-35), em produto ativo ou inativo; o à vista continua obrigatório.
 * - Célula 0 nas demais condições (#54): produto ativo = linha com erro ("Informe um preço maior que
 *   R$ 0,00 ou deixe vazio"); produto inativo = sem preço naquela condição.
 * - Não cria produto: SKU fora do catálogo é erro.
 */

/** Cabeçalhos aceitos para o código do produto (normalizados). */
export const PRICE_SKU_HEADERS = ["sku", "cai"] as const
/** Nome do produto só para conferência na prévia: o do modelo, "Descrição" (comum nas tabelas de preços de fornecedores) ou "Nome". */
const DESCRIPTION_HEADERS = ["nome_conferencia", "descricao", "nome"]

export interface PriceImportCondition {
    chave: string
    rotulo: string
}

export interface PriceImportProduct {
    id: string
    ativo: boolean
    precos: readonly ProductPriceEntry[]
}

export interface PriceImportOffer {
    codigo: string
    nome: string
    /** UFs das filiais da oferta; `"todas"` = oferta para todas as filiais. */
    ufs: "todas" | string[]
    itens: Array<{ productId: string; linhas: OfferLine[] }>
}

export interface PriceImportContext {
    /** Condições ativas, na ordem da empresa (a base `a_vista` primeiro). */
    conditions: PriceImportCondition[]
    /** Produtos da empresa pelo SKU (maiúsculo). */
    products: Map<string, PriceImportProduct>
    /** Ofertas ativas que ainda valem no início da vigência. */
    offers: PriceImportOffer[]
    vigenteDesde: Date
}

/** UF da aba pelo início do nome; `"*"` para "TODAS"; `null` = sem UF (aba ignorada). */
export function ufFromSheetName(nome: string): string | null {
    const text = normalizeText(nome)
    if (/^todas(?![a-z])/.test(text)) return ALL_UFS
    const sigla = /^([a-z]{2})(?![a-z])/.exec(text)?.[1]?.toUpperCase()
    return sigla && UFS.includes(sigla) ? sigla : null
}

const brl = (value: number) => value.toLocaleString("pt-BR", { style: "currency", currency: "BRL" })
const round2 = (value: number) => Math.round(value * 100) / 100

/** Linha da própria UF que valeria no dia (sem cair para "Todas as UFs"). */
function entryAt(precos: readonly ProductPriceEntry[], uf: string, day: Date): ProductPriceEntry | null {
    let best: ProductPriceEntry | null = null
    for (const entry of precos) {
        const desde = new Date(entry.vigenteDesde).getTime()
        if (entry.uf !== uf || desde > day.getTime()) continue
        if (!best || desde > new Date(best.vigenteDesde).getTime()) best = entry
    }
    return best
}

function sameValues(a: Record<string, number>, b: Record<string, number>): boolean {
    const keys = new Set([...Object.keys(a), ...Object.keys(b)])
    for (const key of keys) if (round2(a[key] ?? 0) !== round2(b[key] ?? 0)) return false
    return true
}

/**
 * Alerta da prévia: oferta cujo desconto em R$ ou preço promocional passa do novo preço à vista, ou cujo
 * desconto em R$ deixa o produto grátis na oferta (não bloqueia).
 */
function offerWarnings(offers: PriceImportOffer[], productId: string, uf: string, preco: number): string[] {
    const warnings: string[] = []
    for (const offer of offers) {
        if (uf !== ALL_UFS && offer.ufs !== "todas" && !offer.ufs.includes(uf)) continue
        for (const item of offer.itens) {
            if (item.productId !== productId) continue
            // Aba de uma UF: a linha que vale nela (#267); aba TODAS: todas as linhas (alguma pode usar esse preço).
            const lines = uf === ALL_UFS ? item.linhas : [lineFor(item.linhas, uf)].filter((line): line is OfferLine => line !== null)
            const descontos = [...new Map(lines.flatMap((line) => (line.desconto && line.desconto.tipo !== "percentual" ? [[`${line.desconto.tipo}|${line.desconto.valor}`, line.desconto] as const] : []))).values()]
            for (const desconto of descontos) {
                if (desconto.tipo === "valor" && preco > 0 && round2(desconto.valor) === round2(preco)) {
                    warnings.push(`Oferta ${offer.codigo} (${offer.nome}): o desconto de ${brl(desconto.valor)} deixa o produto grátis na oferta com o novo preço (${brl(preco)})`)
                    continue
                }
                if (desconto.valor <= preco) continue
                const what = desconto.tipo === "valor" ? `o desconto de ${brl(desconto.valor)} é maior que o` : `o preço promocional de ${brl(desconto.valor)} fica acima do`
                warnings.push(`Oferta ${offer.codigo} (${offer.nome}): ${what} novo preço (${brl(preco)})`)
            }
        }
    }
    return warnings
}

function totals(linhas: PriceImportRowDto[]): PriceImportTotals {
    const result: PriceImportTotals = { nova: 0, atualizacao: 0, sem_alteracao: 0, erro: 0, avisos: 0 }
    for (const row of linhas) {
        result[row.status] += 1
        if (row.avisos.length) result.avisos += 1
    }
    return result
}

const ignored = (nome: string, uf: string | null, motivo: string): PriceImportSheetDto => ({ nome, uf: null, motivo: uf ? `${uf}: ${motivo}` : motivo, condicoes: [], colunasIgnoradas: [], condicoesMantidas: [], linhas: [], totais: totals([]) })

/** Valores da linha atual da UF para as condições que a planilha não traz (inclui arquivadas). */
function keptValues(atual: ProductPriceEntry | null, sheetKeys: Set<string>): Record<string, number> {
    return Object.fromEntries(Object.entries(atual?.valores ?? {}).filter(([chave]) => !sheetKeys.has(chave)))
}

export function classifyPriceImport(abas: PriceImportBody["abas"], ctx: PriceImportContext): PriceImportSheetDto[] {
    const base = ctx.conditions.find((item) => item.chave === BASE_CONDITION)
    const seenUfs = new Map<string, string>()
    return abas.map((aba) => {
        const uf = ufFromSheetName(aba.nome)
        if (!uf) return ignored(aba.nome, null, 'Sem UF no nome da aba (ex.: "PR - Tabela" ou "TODAS")')
        if (seenUfs.has(uf)) return ignored(aba.nome, uf, `UF repetida (já veio na aba "${seenUfs.get(uf)}")`)
        seenUfs.set(uf, aba.nome)

        const keys = Object.keys(aba.colunas)
        const skuKey = keys.find((key) => (PRICE_SKU_HEADERS as readonly string[]).includes(key))
        if (!skuKey) return ignored(aba.nome, uf, "Cabeçalho com a coluna SKU ou CAI não encontrado")
        const descKey = keys.find((key) => DESCRIPTION_HEADERS.includes(key))
        const columns = ctx.conditions.flatMap((condition) => {
            const key = keys.find((item) => item === normalizeHeader(condition.rotulo) || item === normalizeHeader(condition.chave))
            return key ? [{ condition, key }] : []
        })
        if (!columns.some((column) => column.condition.chave === BASE_CONDITION)) return ignored(aba.nome, uf, `Coluna "${base?.rotulo ?? "À vista"}" não encontrada`)
        const used = new Set([skuKey, descKey, ...columns.map((column) => column.key)])
        const sheetKeys = new Set(columns.map((column) => column.condition.chave))

        const skus = new Set<string>()
        const linhas: PriceImportRowDto[] = []
        for (const { linha, celulas } of aba.linhas) {
            const sku = String(celulas[skuKey] ?? "").trim().toUpperCase()
            const descricao = descKey ? String(celulas[descKey] ?? "").trim() : ""
            const valores: Record<string, number> = {}
            const errors: string[] = []
            const zeros: string[] = []
            for (const { condition, key } of columns) {
                const raw = celulas[key]
                if (raw === null || raw === undefined || raw === "") continue
                const valor = parseSheetNumber(raw)
                if (valor === null || valor < 0) errors.push(`Valor inválido em "${aba.colunas[key]}"`)
                else if (valor > 0 || condition.chave === BASE_CONDITION) valores[condition.chave] = round2(valor)
                else zeros.push(aba.colunas[key]!)
            }
            // Linha em branco, título de grupo ou total: sem SKU e sem preço.
            if (!sku && !errors.length && !Object.keys(valores).length) continue
            const row = (status: PriceImportRowDto["status"], extra: Partial<PriceImportRowDto> = {}): PriceImportRowDto => ({ linha, sku, descricao, status, avisos: [], valores, anteriores: null, ...extra })
            const product = ctx.products.get(sku)
            if (!sku) linhas.push(row("erro", { motivo: "SKU/CAI em branco" }))
            else if (skus.has(sku)) linhas.push(row("erro", { motivo: "SKU repetido nesta aba" }))
            else if (errors.length) linhas.push(row("erro", { motivo: errors.join("; ") }))
            else if (product?.ativo && zeros.length) linhas.push(row("erro", { motivo: `${PRICE_POSITIVE_MESSAGE} (${zeros.map((col) => `"${col}"`).join(", ")})` }))
            else if (typeof valores[BASE_CONDITION] !== "number") linhas.push(row("erro", { motivo: `Informe o preço "${base?.rotulo ?? "À vista"}"` }))
            else if (!product) linhas.push(row("erro", { motivo: "Produto não cadastrado (a tabela de preços não cria produto)" }))
            else {
                const atual = entryAt(product.precos, uf, ctx.vigenteDesde)
                const merged = { ...keptValues(atual, sheetKeys), ...valores }
                const status = !atual ? "nova" : sameValues(atual.valores, merged) ? "sem_alteracao" : "atualizacao"
                const avisos = status === "sem_alteracao" ? [] : offerWarnings(ctx.offers, product.id, uf, valores[BASE_CONDITION]!)
                linhas.push(row(status, { valores: merged, anteriores: atual ? { ...atual.valores } : null, avisos }))
            }
            if (sku) skus.add(sku)
        }
        return {
            nome: aba.nome,
            uf,
            condicoes: columns.map((column) => column.condition.chave),
            colunasIgnoradas: keys.filter((key) => !used.has(key)).map((key) => aba.colunas[key]!),
            condicoesMantidas: ctx.conditions.filter((condition) => !sheetKeys.has(condition.chave)).map((condition) => condition.rotulo),
            linhas,
            totais: totals(linhas),
        }
    })
}
