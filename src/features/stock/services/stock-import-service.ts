import { Types } from "mongoose"
import { dbConnect } from "@/lib/db"
import { StockBalance, type IStockBalance } from "@/lib/db/models/StockBalance"
import { recordAudit } from "@/lib/audit/record"
import { DomainError } from "@/lib/auth/company-route"
import type { CompanyContext } from "@/lib/auth/context"
import { loggerFor } from "@/lib/logger"
import { countTotals, type ImportExecutionResult, type ImportValidationResult, type RawImportRow, type ValidatedImportRow } from "@/features/spreadsheet-import/types"
import { buildTemplateWorkbook, cellText, parseSheetDate, parseSheetNumber, type TemplateColumn } from "@/features/spreadsheet-import/utils/spreadsheet"
import { getEntitySource, markSyncSuccess, type SourceRef } from "@/features/data-sources/services/data-source-service"
import { publishStockEvent, resolveStockRefs, STOCK_REASONS, upsertStock, type StockWrite } from "../engine/stock"

/**
 * Estoque por planilha (issue #116), no padrão das importações do CRM: modelo, prévia com cada linha
 * classificada (nova, atualização ou erro com o motivo) e confirmação gravando só as válidas, pelo
 * MESMO motor da API de entrada. A planilha é a foto da linha: célula opcional em branco limpa o
 * valor. Reenviar os mesmos valores é atualização (renova a data da atualização). Só com a fonte do
 * estoque = Planilha (senão 409).
 */

export const STOCK_TEMPLATE_COLUMNS: TemplateColumn[] = [
    { header: "Código do produto", example: "443664", width: 18 },
    { header: "Código da filial", example: "CASCAVEL", width: 16 },
    { header: "Disponível", example: "5", width: 12 },
    { header: "Reservado", example: "2", width: 12 },
    { header: "Em trânsito", example: "20", width: 12 },
    { header: "Previsão de chegada", example: "05/11/2026", width: 18 },
    { header: "Estoque mínimo", example: "10", width: 14 },
]

const TEMPLATE_NOTES = [
    "Uma linha por produto e filial: o código do produto (SKU) e o código da filial precisam existir no CRM.",
    "Disponível é obrigatório (a partir de 0). Reservado, Em trânsito, Previsão de chegada e Estoque mínimo são opcionais.",
    "Célula opcional em branco limpa o valor gravado. Previsão de chegada no formato dd/mm/aaaa.",
    "Cada linha gravada guarda a data e a hora da importação (sem atualização há mais de 24 horas aparece como Desatualizado).",
]

export function stockImportTemplate(): Uint8Array {
    return buildTemplateWorkbook(STOCK_TEMPLATE_COLUMNS, "Estoque", TEMPLATE_NOTES)
}

export interface StockImportShown {
    disponivel: number | null
    reservado: number | null
    emTransito: number | null
    /** `AAAA-MM-DD`. */
    previsaoChegada: string | null
    estoqueMinimo: number | null
}

export interface StockImportRowData extends StockImportShown {
    produto: string
    filial: string
    /** Valor gravado hoje, só nos campos que a linha muda. */
    antes?: Partial<StockImportShown>
}

interface ResolvedRow extends ValidatedImportRow<StockImportRowData> {
    write?: StockWrite
}

const SHOWN_FIELDS = ["disponivel", "reservado", "emTransito", "previsaoChegada", "estoqueMinimo"] as const

/** Número opcional: vazio = `null`; inválido ou negativo = erro. */
function optionalQuantity(raw: RawImportRow, key: string, label: string): { value: number | null } | { erro: string } {
    if (!cellText(raw, key)) return { value: null }
    const value = parseSheetNumber(raw[key] ?? null)
    if (value === null || value < 0) return { erro: `${label} inválido: informe um número a partir de 0` }
    return { value }
}

function sheetDay(raw: RawImportRow, key: string): { value: string | null } | { erro: string } {
    if (!cellText(raw, key)) return { value: null }
    const date = parseSheetDate(raw[key] ?? null)
    if (!date) return { erro: "Previsão de chegada inválida: use dd/mm/aaaa" }
    return { value: date.toISOString().slice(0, 10) }
}

type CurrentBalance = Pick<IStockBalance, "productId" | "branchId" | "disponivel" | "reservado" | "emTransito" | "previsaoChegada" | "estoqueMinimo">

const shownOf = (balance: CurrentBalance): StockImportShown => ({
    disponivel: balance.disponivel,
    reservado: balance.reservado ?? null,
    emTransito: balance.emTransito ?? null,
    previsaoChegada: balance.previsaoChegada ? new Date(balance.previsaoChegada).toISOString().slice(0, 10) : null,
    estoqueMinimo: balance.estoqueMinimo ?? null,
})

async function requireSpreadsheetSource(companyId: string): Promise<SourceRef> {
    const source = await getEntitySource(companyId, "estoque")
    if (source?.conector === "planilha") return source
    const from = source ? `O estoque desta empresa vem da ${source.nome}` : "Esta empresa não usa estoque"
    throw new DomainError(409, `${from}. Para importar por planilha, escolha a fonte Planilha em Configurações › Fontes de dados.`, "SOURCE_NOT_SPREADSHEET")
}

async function validateRows(ctx: CompanyContext, rows: RawImportRow[]): Promise<ResolvedRow[]> {
    await dbConnect()
    const codes = rows.map((raw) => ({ produto: cellText(raw, "codigo_do_produto").toUpperCase(), filial: cellText(raw, "codigo_da_filial").toUpperCase() }))
    const refs = await resolveStockRefs(
        ctx.companyId,
        codes.map((code) => code.produto).filter(Boolean),
        codes.map((code) => code.filial).filter(Boolean),
    )
    const productIds = [...new Set(refs.products.values())].map((id) => new Types.ObjectId(id))
    const current = new Map(
        (productIds.length
            ? ((await StockBalance.find({ companyId: ctx.companyId, productId: { $in: productIds } })
                  .select("productId branchId disponivel reservado emTransito previsaoChegada estoqueMinimo")
                  .lean()) as CurrentBalance[])
            : []
        ).map((balance) => [`${String(balance.productId)}|${String(balance.branchId)}`, balance]),
    )
    const seen = new Set<string>()
    return rows.map((raw, index) => {
        const linha = index + 2
        const { produto, filial } = codes[index]!
        const disponivelText = cellText(raw, "disponivel")
        const disponivel = disponivelText ? parseSheetNumber(raw.disponivel ?? null) : null
        const reservado = optionalQuantity(raw, "reservado", "Reservado")
        const emTransito = optionalQuantity(raw, "em_transito", "Em trânsito")
        const previsao = sheetDay(raw, "previsao_de_chegada")
        const minimo = optionalQuantity(raw, "estoque_minimo", "Estoque mínimo")
        const dados: StockImportRowData = {
            produto,
            filial,
            disponivel,
            reservado: "value" in reservado ? reservado.value : null,
            emTransito: "value" in emTransito ? emTransito.value : null,
            previsaoChegada: "value" in previsao ? previsao.value : null,
            estoqueMinimo: "value" in minimo ? minimo.value : null,
        }
        const erro = (motivo: string): ResolvedRow => ({ linha, status: "erro", motivo, dados })
        if (!produto) return erro("Código do produto obrigatório")
        if (!filial) return erro("Código da filial obrigatório")
        if (!disponivelText) return erro("Disponível obrigatório")
        if (disponivel === null || disponivel < 0) return erro("Disponível inválido: informe um número a partir de 0")
        for (const parsed of [reservado, emTransito, previsao, minimo]) if ("erro" in parsed) return erro(parsed.erro)
        const productId = refs.products.get(produto)
        if (!productId) return erro(`Produto ${produto}: ${STOCK_REASONS.product}`)
        const branchId = refs.branches.get(filial)
        if (!branchId) return erro(`Filial ${filial}: ${STOCK_REASONS.branch}`)
        const key = `${productId}|${branchId}`
        if (seen.has(key)) return erro("Produto e filial repetidos na planilha")
        seen.add(key)

        const write: StockWrite = { productId, branchId, disponivel, reservado: dados.reservado, emTransito: dados.emTransito, previsaoChegada: dados.previsaoChegada, estoqueMinimo: dados.estoqueMinimo }
        const stored = current.get(key)
        if (!stored) return { linha, status: "nova", dados, write }
        const gravado = shownOf(stored)
        const antes: Partial<StockImportShown> = {}
        for (const field of SHOWN_FIELDS) if (dados[field] !== gravado[field]) Object.assign(antes, { [field]: gravado[field] })
        if (Object.keys(antes).length === 0) return { linha, status: "atualizacao", dados, write, aviso: "Mesmos valores: só a data da atualização muda" }
        return { linha, status: "atualizacao", dados: { ...dados, antes }, write }
    })
}

const toPreview = ({ linha, status, motivo, aviso, dados }: ResolvedRow): ValidatedImportRow<StockImportRowData> => ({ linha, status, dados, ...(motivo ? { motivo } : {}), ...(aviso ? { aviso } : {}) })

export async function validateStockImport(ctx: CompanyContext, rows: RawImportRow[]): Promise<ImportValidationResult<StockImportRowData>> {
    await requireSpreadsheetSource(ctx.companyId)
    const output = (await validateRows(ctx, rows)).map(toPreview)
    return { rows: output, totais: countTotals(output) }
}

export async function importStock(ctx: CompanyContext, rows: RawImportRow[], arquivoNome?: string): Promise<ImportExecutionResult> {
    const source = await requireSpreadsheetSource(ctx.companyId)
    const resolved = await validateRows(ctx, rows)
    const valid = resolved.filter((row) => row.write)
    const now = new Date()
    await upsertStock(
        ctx.companyId,
        valid.map((row) => row.write!),
        { actor: ctx.auth.authId, now, origem: "planilha", fonteId: source.id },
    )
    if (valid.length) await markSyncSuccess(source.id, "estoque", now)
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
        entidade: "ImportacaoEstoque",
        entidadeId: arquivoNome ?? "planilha",
        acao: "IMPORTAR",
        depois: { arquivoNome: arquivoNome ?? null, criadas: result.criadas, atualizadas: result.atualizadas, recusadas: result.recusadas },
    })
    if (valid.length) await publishStockEvent(ctx.companyId, "planilha")
    loggerFor({ companyId: ctx.companyId, userId: ctx.auth.userId }).info({ saldos: valid.length, recusadas: result.recusadas }, "[stock] Importação de estoque concluída")
    return result
}
