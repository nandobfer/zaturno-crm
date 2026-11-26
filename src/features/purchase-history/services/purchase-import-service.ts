import { dbConnect } from "@/lib/db"
import { recordAudit } from "@/lib/audit/record"
import { DomainError } from "@/lib/auth/company-route"
import type { CompanyContext } from "@/lib/auth/context"
import { loggerFor } from "@/lib/logger"
import { normalizeDocument } from "@/features/clients/utils/document"
import { countTotals, type ImportExecutionResult, type ImportValidationResult, type RawImportRow, type ValidatedImportRow } from "@/features/spreadsheet-import/types"
import { buildTemplateWorkbook, cellText, parseSheetDate, parseSheetNumber, type TemplateColumn } from "@/features/spreadsheet-import/utils/spreadsheet"
import { getEntitySource, markSyncSuccess, type SourceRef } from "@/features/data-sources/services/data-source-service"
import { PURCHASE_REASONS, publishPurchaseHistoryEvent, purchaseKey, replacePurchaseMonths, resolvePurchaseRefs, storedPurchases, type PurchaseWrite } from "../engine/purchase-history"
import { currentDay, currentMonth, formatMonth, parseMonth, purchaseDayDate } from "../utils/months"

/**
 * Histórico de compras por planilha (issue #125), no padrão das importações do CRM: modelo, prévia com
 * cada linha classificada (nova, atualização ou erro com o motivo) e confirmação gravando só as válidas.
 * Cada linha é o total MENSAL de um cliente, produto e filial; a planilha SUBSTITUI o mês inteiro de cada
 * filial que aparece nela (o que estava gravado e não veio é apagado). Só com a fonte do histórico =
 * Planilha (senão 409); permissão própria `purchase_history.import`.
 */

export const PURCHASE_TEMPLATE_COLUMNS: TemplateColumn[] = [
    { header: "Documento do cliente", example: "11.222.333/0001-81", width: 22 },
    { header: "Código do produto", example: "443664", width: 18 },
    { header: "Código da filial", example: "CASCAVEL", width: 16 },
    { header: "Mês", example: "09/2026", width: 10 },
    { header: "Data da última compra", example: "23/09/2026", width: 20 },
    { header: "Quantidade", example: "12", width: 12 },
]

const TEMPLATE_NOTES = [
    "Uma linha por cliente, produto, filial e mês: o total comprado no mês, na unidade do produto (decimal aceito, maior que 0).",
    "Documento do cliente (CPF ou CNPJ), código do produto (SKU) e código da filial precisam existir no CRM. Mês no formato mm/aaaa.",
    "Data da última compra (opcional): o dia da compra mais recente do cliente naquele produto e mês, no formato dd/mm/aaaa, dentro do mês da linha e não futura.",
    "A planilha SUBSTITUI o mês inteiro de cada filial que aparece nela: o que estava gravado naquele mês e filial e não está na planilha é apagado.",
    "Envie todas as compras do mês de cada filial no mesmo arquivo (até 5.000 linhas; acima disso, divida por filial ou por mês).",
]

export function purchaseImportTemplate(): Uint8Array {
    return buildTemplateWorkbook(PURCHASE_TEMPLATE_COLUMNS, "Histórico de compras", TEMPLATE_NOTES)
}

export interface PurchaseImportRowData {
    cliente: string
    produto: string
    filial: string
    /** `mm/aaaa`. */
    mes: string
    quantidade: number | null
    /** Data da última compra (`dd/mm/aaaa`), opcional; `null` = sem a data. */
    ultimaCompra: string | null
    /** Valores gravados hoje, só dos campos que mudam. */
    antes?: { quantidade?: number; ultimaCompra?: string | null }
}

interface ResolvedRow extends ValidatedImportRow<PurchaseImportRowData> {
    write?: PurchaseWrite
}

/** Mês da célula: `mm/aaaa`, `aaaa-mm` ou uma data (o Excel converte `09/2026` em 01/09/2026). */
export function sheetMonth(value: string | number | boolean | null | undefined): string | null {
    if (value === null || value === undefined || typeof value === "boolean") return null
    const direct = typeof value === "string" ? parseMonth(value) : null
    if (direct) return direct
    const date = parseSheetDate(value)
    return date ? date.toISOString().slice(0, 7) : null
}

/** Dia da célula (`dd/mm/aaaa`, ISO ou data do Excel) → `AAAA-MM-DD`; `null` = inválido. */
export function sheetDay(value: string | number | boolean | null | undefined): string | null {
    const date = parseSheetDate(value ?? null)
    return date ? date.toISOString().slice(0, 10) : null
}

/** `AAAA-MM-DD` → `dd/mm/aaaa`. */
const formatDayBr = (dia: string) => dia.split("-").reverse().join("/")
const storedDay = (date: Date | null) => (date ? formatDayBr(date.toISOString().slice(0, 10)) : null)

async function requireSpreadsheetSource(companyId: string): Promise<SourceRef> {
    const source = await getEntitySource(companyId, "historicoCompras")
    if (source?.conector === "planilha") return source
    const from = source ? `O histórico de compras desta empresa vem da ${source.nome}` : "Esta empresa não usa histórico de compras"
    throw new DomainError(409, `${from}. Para importar por planilha, escolha a fonte Planilha em Configurações › Fontes de dados.`, "SOURCE_NOT_SPREADSHEET")
}

async function validateRows(ctx: CompanyContext, source: SourceRef, rows: RawImportRow[], now: Date): Promise<ResolvedRow[]> {
    await dbConnect()
    const cells = rows.map((raw) => ({
        documento: typeof raw.documento_do_cliente === "boolean" ? null : normalizeDocument(raw.documento_do_cliente ?? null),
        cliente: cellText(raw, "documento_do_cliente"),
        produto: cellText(raw, "codigo_do_produto").toUpperCase(),
        filial: cellText(raw, "codigo_da_filial").toUpperCase(),
        mes: sheetMonth(raw.mes ?? null),
        mesTexto: cellText(raw, "mes"),
        quantidadeTexto: cellText(raw, "quantidade"),
        quantidade: parseSheetNumber(raw.quantidade ?? null),
        diaTexto: cellText(raw, "data_da_ultima_compra"),
        dia: sheetDay(raw.data_da_ultima_compra ?? null),
    }))
    const refs = await resolvePurchaseRefs(
        ctx.companyId,
        cells.map((cell) => cell.documento ?? ""),
        cells.map((cell) => cell.produto),
        cells.map((cell) => cell.filial),
    )
    const mesAtual = currentMonth(now)
    const hoje = currentDay(now)
    const seen = new Set<string>()
    const resolved: ResolvedRow[] = cells.map((cell, index) => {
        const linha = index + 2
        const dados: PurchaseImportRowData = { cliente: cell.cliente, produto: cell.produto, filial: cell.filial, mes: cell.mes ? formatMonth(cell.mes) : cell.mesTexto, quantidade: cell.quantidade, ultimaCompra: cell.dia ? formatDayBr(cell.dia) : cell.diaTexto || null }
        const erro = (motivo: string): ResolvedRow => ({ linha, status: "erro", motivo, dados })
        if (!cell.cliente) return erro("Documento do cliente obrigatório")
        if (!cell.produto) return erro("Código do produto obrigatório")
        if (!cell.filial) return erro("Código da filial obrigatório")
        if (!cell.mesTexto) return erro("Mês obrigatório")
        if (!cell.mes) return erro("Mês inválido: use mm/aaaa")
        if (cell.mes > mesAtual) return erro(`Mês ${formatMonth(cell.mes)}: ${PURCHASE_REASONS.future}`)
        if (!cell.quantidadeTexto) return erro("Quantidade obrigatória")
        if (cell.quantidade === null || cell.quantidade <= 0) return erro("Quantidade inválida: informe um número maior que 0")
        if (cell.diaTexto && !cell.dia) return erro("Data da última compra inválida: use dd/mm/aaaa")
        if (cell.dia && cell.dia.slice(0, 7) !== cell.mes) return erro(`Data da última compra fora do mês ${formatMonth(cell.mes)}`)
        if (cell.dia && cell.dia > hoje) return erro("Data da última compra no futuro")
        const clientId = cell.documento ? refs.clients.get(cell.documento) : undefined
        if (!cell.documento) return erro("Documento do cliente inválido: informe um CPF ou CNPJ válido")
        if (!clientId) return erro(`Cliente ${cell.cliente}: ${PURCHASE_REASONS.client}`)
        if (!refs.products.has(cell.produto)) return erro(`Produto ${cell.produto}: ${PURCHASE_REASONS.product}`)
        const filialId = refs.branches.get(cell.filial)
        if (!filialId) return erro(`Filial ${cell.filial}: ${PURCHASE_REASONS.branch}`)
        const write: PurchaseWrite = { clientId, filialId, sku: cell.produto, mes: cell.mes, quantidade: cell.quantidade, ultimaCompraEm: cell.dia ? purchaseDayDate(cell.dia) : null }
        if (seen.has(purchaseKey(write))) return erro("Cliente, produto, filial e mês repetidos na planilha")
        seen.add(purchaseKey(write))
        return { linha, status: "nova", dados, write }
    })

    const stored = await storedPurchases(
        ctx.companyId,
        source.id,
        resolved.flatMap((row) => (row.write ? [row.write] : [])),
        "filial",
    )
    return resolved.map((row) => {
        if (!row.write) return row
        const before = stored.get(purchaseKey(row.write))
        if (before === undefined) return row
        const antes: NonNullable<PurchaseImportRowData["antes"]> = {}
        if (before.quantidade !== row.write.quantidade) antes.quantidade = before.quantidade
        const diaAntes = storedDay(before.ultimaCompraEm)
        if (diaAntes !== storedDay(row.write.ultimaCompraEm ?? null)) antes.ultimaCompra = diaAntes
        return Object.keys(antes).length === 0
            ? { ...row, status: "atualizacao", aviso: "Mesma quantidade já gravada" }
            : { ...row, status: "atualizacao", dados: { ...row.dados, antes } }
    })
}

const toPreview = ({ linha, status, motivo, aviso, dados }: ResolvedRow): ValidatedImportRow<PurchaseImportRowData> => ({ linha, status, dados, ...(motivo ? { motivo } : {}), ...(aviso ? { aviso } : {}) })

export async function validatePurchaseImport(ctx: CompanyContext, rows: RawImportRow[]): Promise<ImportValidationResult<PurchaseImportRowData>> {
    const source = await requireSpreadsheetSource(ctx.companyId)
    const output = (await validateRows(ctx, source, rows, new Date())).map(toPreview)
    return { rows: output, totais: countTotals(output) }
}

export async function importPurchases(ctx: CompanyContext, rows: RawImportRow[], arquivoNome?: string): Promise<ImportExecutionResult> {
    const source = await requireSpreadsheetSource(ctx.companyId)
    const now = new Date()
    const resolved = await validateRows(ctx, source, rows, now)
    const writes = resolved.flatMap((row) => (row.write ? [row.write] : []))
    const { criados, atualizados, meses, removidos } = await replacePurchaseMonths(ctx.companyId, source, "planilha", writes, now, "filial")
    if (writes.length) await markSyncSuccess(source.id, "historicoCompras", now)
    const errors = resolved.filter((row) => row.status === "erro")
    const result: ImportExecutionResult = {
        criadas: criados,
        atualizadas: atualizados,
        recusadas: errors.length,
        erros: errors.map((row) => ({ linha: row.linha, motivo: row.motivo ?? "Linha inválida" })),
    }
    await recordAudit({
        companyId: ctx.companyId,
        userId: ctx.auth.userId,
        authId: ctx.auth.authId,
        entidade: "ImportacaoHistoricoCompras",
        entidadeId: arquivoNome ?? "planilha",
        acao: "IMPORTAR",
        depois: { arquivoNome: arquivoNome ?? null, criadas: criados, atualizadas: atualizados, recusadas: result.recusadas, mesesSubstituidos: meses, removidas: removidos },
    })
    if (writes.length) await publishPurchaseHistoryEvent(ctx.companyId, "planilha")
    loggerFor({ companyId: ctx.companyId, userId: ctx.auth.userId }).info({ linhas: writes.length, meses, removidos, recusadas: result.recusadas }, "[purchase-history] Importação do histórico de compras concluída")
    return result
}
