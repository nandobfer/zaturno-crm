import { dbConnect } from "@/lib/db"
import { Product, type IProduct } from "@/lib/db/models/Product"
import { recordAudit } from "@/lib/audit/record"
import type { CompanyContext } from "@/lib/auth/context"
import { loggerFor } from "@/lib/logger"
import { countTotals, type ImportExecutionResult, type ImportValidationResult, type RawImportRow, type ValidatedImportRow } from "@/features/spreadsheet-import/types"
import { buildTemplateWorkbook, cellText, parseSheetNumber, type TemplateColumn } from "@/features/spreadsheet-import/utils/spreadsheet"
import { upsertProducts, type ProductWrite } from "@/features/data-sources/engine/products"
import { brasiliaDay } from "@/features/offers/constants"
import { publishCatalogEvent } from "./catalog-events"
import { PRODUCTS_EVENT } from "../constants"
import { ALL_UFS, basePriceTimeline, resolvePrice, type ProductPriceEntry } from "../pricing"
import { activeBasePriceIssue } from "../price-rules"
import { dayLabel } from "../utils/price-groups"

/**
 * Carga de produtos por planilha, mesmo fluxo da importação de clientes. Uma linha por produto;
 * reimportar pelo SKU atualiza. A gravação é a do motor de produtos (`upsertProducts`, a mesma da
 * API de entrada). A imagem não vem pela planilha (é enviada na tela do produto).
 * - Produto que já existe é comparado com o cadastro: o que muda traz o valor atual (`antes`), a
 *   linha igual vira "sem alteração" (não é gravada) e os efeitos no preço viram aviso.
 * - Célula em branco não mexe no que está gravado (produto novo: unidade "un", ativo, e nome e
 *   preço obrigatórios). O preço é o à vista de "Todas as UFs" a partir de hoje.
 */

export const PRODUCT_TEMPLATE_COLUMNS: TemplateColumn[] = [
    { header: "SKU", example: "443664", width: 16 },
    { header: "Nome", example: "PNEU 295/80R22.5", width: 30 },
    { header: "Descrição", example: "Pneu radial para carga", width: 36 },
    { header: "Categoria", example: "Pneus de carga", width: 20 },
    { header: "Unidade", example: "un", width: 10 },
    { header: "Preço", example: "2.499,90", width: 12 },
    { header: "Ativo", example: "Sim", width: 8 },
]

/** Campos como aparecem na prévia: o que fica gravado (célula em branco = o valor atual). */
export interface ProductImportShown {
    nome: string
    descricao: string
    categoria: string
    unidade: string
    /** Preço à vista de "Todas as UFs". */
    preco: number | null
    ativo: boolean
}

export interface ProductImportRowData extends ProductImportShown {
    sku: string
    /** Valor gravado hoje, só nos campos que a linha muda. */
    antes?: Partial<ProductImportShown>
}

type CurrentProduct = Pick<IProduct, "sku" | "nome" | "descricao" | "categoria" | "unidade" | "ativo" | "precos">

interface ResolvedRow extends ValidatedImportRow<ProductImportRowData> {
    write?: ProductWrite
}

const falsy = (value: string) => /^(n|nao|não|0|false|falso|inativo)$/i.test(value.trim())

const TEMPLATE_NOTES = [
    "Uma linha por produto; o SKU identifica o produto (reimportar atualiza pelo SKU).",
    "Produto novo: SKU, Nome e Preço são obrigatórios; Unidade em branco = un; Ativo em branco = Sim.",
    "Produto que já existe: célula em branco mantém o valor atual (não apaga nem reativa). Para apagar a descrição ou a categoria, use a tela do produto.",
    'Preço = à vista de "Todas as UFs" a partir de hoje. Preço por UF e por condição de pagamento: use a importação "Tabela de preços por UF".',
    "Ativo: Sim ou Não. Produto ativo precisa de preço maior que R$ 0,00; inativo pode ficar com 0.",
]

export function productImportTemplate(): Uint8Array {
    return buildTemplateWorkbook(PRODUCT_TEMPLATE_COLUMNS, "Produtos", TEMPLATE_NOTES)
}

/**
 * Avisos quando o preço de "Todas as UFs" muda (`basePriceTimeline`: linha da UF sem o à vista =
 * sem preço na UF, sem cair para "Todas as UFs"): UF com preço próprio ou sem preço não muda, e um
 * preço agendado (de "Todas as UFs" ou de uma UF) passa a valer na data dele.
 */
function priceWarnings(precos: readonly ProductPriceEntry[], now: Date): string[] {
    const today = brasiliaDay(now)
    const timeline = basePriceTimeline(precos, now)
    const current = timeline.filter((row) => row.uf !== ALL_UFS && row.desde <= today)
    const scheduled = new Map<string, string>()
    for (const row of timeline) if (row.desde > today && !scheduled.has(row.uf)) scheduled.set(row.uf, row.desde)
    const ufs = (rows: typeof current) => rows.map((row) => row.uf).sort().join(", ")

    const avisos: string[] = []
    const own = current.filter((row) => row.valor !== null)
    const withoutPrice = current.filter((row) => row.valor === null)
    if (own.length) avisos.push(`Tem preço próprio em ${ufs(own)}: lá continua valendo o preço da UF`)
    if (withoutPrice.length) avisos.push(`Sem preço em ${ufs(withoutPrice)}: a planilha não muda isso (só "Todas as UFs")`)
    const all = scheduled.get(ALL_UFS)
    if (all) avisos.push(`Há preço agendado para ${dayLabel(all)}, que substitui este a partir dessa data`)
    for (const [uf, desde] of [...scheduled].filter(([uf]) => uf !== ALL_UFS).sort(([a], [b]) => a.localeCompare(b))) {
        avisos.push(`Preço agendado em ${uf} para ${dayLabel(desde)}: a partir dessa data lá vale o preço da UF`)
    }
    return avisos
}

function resolveRow(raw: RawImportRow, linha: number, current: CurrentProduct | undefined, now: Date): ResolvedRow {
    const sku = cellText(raw, "sku").toUpperCase()
    const nome = cellText(raw, "nome")
    const unidade = cellText(raw, "unidade")
    const precoText = cellText(raw, "preco")
    const preco = precoText ? parseSheetNumber(raw.preco ?? null) : undefined
    const ativoText = cellText(raw, "ativo")
    const currentPrice = current ? resolvePrice(current.precos, { data: now }) : null
    const dados: ProductImportRowData = {
        sku,
        nome: nome || current?.nome || "",
        descricao: cellText(raw, "descricao") || current?.descricao || "",
        categoria: cellText(raw, "categoria") || current?.categoria || "",
        unidade: unidade || current?.unidade || "un",
        preco: preco === undefined ? currentPrice : preco,
        ativo: ativoText ? !falsy(ativoText) : (current?.ativo ?? true),
    }
    const erro = (motivo: string): ResolvedRow => ({ linha, status: "erro", motivo, dados })
    if (!sku) return erro("SKU obrigatório")
    if (/\s/.test(sku)) return erro("O SKU não pode ter espaços")
    if (sku.length > 60) return erro("SKU com mais de 60 caracteres")
    if (dados.nome.length < 2) return erro(current ? "Nome com menos de 2 caracteres" : "Nome do produto obrigatório")
    if (preco === null || (preco !== undefined && preco < 0)) return erro("Preço inválido")
    if (preco === undefined && !current) return erro("Preço obrigatório para produto novo")
    if (unidade.length > 10) return erro("Unidade com mais de 10 caracteres")
    // Produto ativo precisa de preço > 0 (#54): o da linha ou, em branco, o que já vale.
    const issue = activeBasePriceIssue(dados.ativo, dados.preco)
    if (issue) return erro(issue)

    const { nome: name, descricao, categoria, ativo } = dados
    const write: ProductWrite = { sku, nome: name, descricao, categoria, unidade: dados.unidade, ativo, ...(preco !== undefined ? { preco } : {}) }
    if (!current) return { linha, status: "nova", dados, write }

    const antes: Partial<ProductImportShown> = {}
    const gravado: Omit<ProductImportShown, "preco"> = { nome: current.nome, descricao: current.descricao ?? "", categoria: current.categoria ?? "", unidade: current.unidade || "un", ativo: current.ativo }
    for (const key of ["nome", "descricao", "categoria", "unidade", "ativo"] as const) {
        if (dados[key] !== gravado[key]) Object.assign(antes, { [key]: gravado[key] })
    }
    const priceChanged = preco !== undefined && preco !== currentPrice
    if (priceChanged) antes.preco = currentPrice
    if (Object.keys(antes).length === 0) return { linha, status: "sem_alteracao", dados }

    const avisos = priceChanged ? priceWarnings(current.precos ?? [], now) : []
    if (!dados.ativo && !ativoText) avisos.push("Produto inativo: é atualizado e continua inativo")
    return { linha, status: "atualizacao", dados: { ...dados, antes }, write, ...(avisos.length ? { aviso: avisos.join(" · ") } : {}) }
}

async function validateRows(ctx: CompanyContext, rows: RawImportRow[]): Promise<ResolvedRow[]> {
    await dbConnect()
    const skus = [...new Set(rows.map((row) => cellText(row, "sku").toUpperCase()).filter(Boolean))]
    const existing = new Map(
        (
            (await Product.find({ companyId: ctx.companyId, sku: { $in: skus } })
                .select("sku nome descricao categoria unidade ativo precos")
                .lean()) as CurrentProduct[]
        ).map((product) => [product.sku, product]),
    )
    const now = new Date()
    const seen = new Set<string>()
    return rows.map((raw, index) => {
        const row = resolveRow(raw, index + 2, existing.get(cellText(raw, "sku").toUpperCase()), now)
        if (row.status === "erro") return row
        if (seen.has(row.dados.sku)) return { linha: row.linha, status: "erro", motivo: "SKU repetido na planilha", dados: row.dados }
        seen.add(row.dados.sku)
        return row
    })
}

const toPreview = ({ linha, status, motivo, aviso, dados }: ResolvedRow): ValidatedImportRow<ProductImportRowData> => ({
    linha,
    status,
    dados,
    ...(motivo ? { motivo } : {}),
    ...(aviso ? { aviso } : {}),
})

export async function validateProductImport(ctx: CompanyContext, rows: RawImportRow[]): Promise<ImportValidationResult<ProductImportRowData>> {
    const output = (await validateRows(ctx, rows)).map(toPreview)
    return { rows: output, totais: countTotals(output) }
}

export async function importProducts(ctx: CompanyContext, rows: RawImportRow[], arquivoNome?: string): Promise<ImportExecutionResult> {
    const resolved = await validateRows(ctx, rows)
    const valid = resolved.filter((row) => row.write)
    await upsertProducts(
        ctx.companyId,
        valid.map((row) => row.write!),
        ctx.auth.authId,
        new Date(),
        "planilha",
    )
    const errors = resolved.filter((row) => row.status === "erro")
    const result: ImportExecutionResult = {
        criadas: valid.filter((row) => row.status === "nova").length,
        atualizadas: valid.filter((row) => row.status === "atualizacao").length,
        recusadas: errors.length,
        erros: errors.map((row) => ({ linha: row.linha, motivo: row.motivo ?? "Linha inválida" })),
    }
    await recordAudit({
        companyId: ctx.companyId,
        userId: ctx.auth.userId,
        authId: ctx.auth.authId,
        entidade: "ImportacaoProdutos",
        entidadeId: arquivoNome ?? "planilha",
        acao: "IMPORTAR",
        depois: {
            arquivoNome: arquivoNome ?? null,
            criadas: result.criadas,
            atualizadas: result.atualizadas,
            recusadas: result.recusadas,
        },
    })
    if (valid.length)
        await publishCatalogEvent(ctx.companyId, PRODUCTS_EVENT, {
            origem: "planilha",
        })
    loggerFor({ companyId: ctx.companyId, userId: ctx.auth.userId }).info({ produtos: valid.length, recusadas: result.recusadas }, "[products] Carga de produtos concluída")
    return result
}
