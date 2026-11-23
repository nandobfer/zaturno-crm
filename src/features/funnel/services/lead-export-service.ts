import * as XLSX from "xlsx"
import { dbConnect } from "@/lib/db"
import { recordAudit } from "@/lib/audit/record"
import type { CompanyContext } from "@/lib/auth/context"
import { loggerFor } from "@/lib/logger"
import type { LeadExportInput } from "../schemas"
import { columnLabel, columnText } from "../utils/lead-table-columns"
import { sanitizeVisibleColumns, type TableColumnKey } from "../utils/lead-table"
import { buildLeadRows, resolveSelection } from "./lead-table-query"

/**
 * Exportar da visão Lista (`funnel.export`): planilha com os leads selecionados (ou
 * todos os do filtro) e só as colunas visíveis, na ordem da lista. Auditada (`EXPORTAR`).
 */

const CHUNK = 500

export async function exportFunnelLeads(ctx: CompanyContext, input: LeadExportInput): Promise<{ bytes: Uint8Array; total: number }> {
    await dbConnect()
    const { leads, facts, fields } = await resolveSelection(ctx, input.selecao, input.ordem)
    const columns: TableColumnKey[] = sanitizeVisibleColumns(input.colunas, fields.map((def) => def.chave))
    const campos = fields.filter((def) => columns.includes(`campo:${def.chave}`))

    const header = columns.map((key) => columnLabel(key, fields))
    const body: string[][] = []
    for (let start = 0; start < leads.length; start += CHUNK) {
        const rows = await buildLeadRows(ctx, leads.slice(start, start + CHUNK), facts, campos, { unclosed: columns.includes("cotacaoNaoFechada") })
        for (const row of rows) body.push(columns.map((key) => columnText(row, key, campos, facts.board)))
    }

    const sheet = XLSX.utils.aoa_to_sheet([header, ...body])
    sheet["!cols"] = columns.map((key, index) => ({ wch: Math.max(14, header[index]!.length + 2, key === "cliente" ? 48 : 0) }))
    const workbook = XLSX.utils.book_new()
    XLSX.utils.book_append_sheet(workbook, sheet, "Funil")
    const bytes = new Uint8Array(XLSX.write(workbook, { type: "array", bookType: "xlsx" }) as ArrayBuffer)

    await recordAudit({
        companyId: ctx.companyId,
        userId: ctx.auth.userId,
        authId: ctx.auth.authId,
        entidade: "Lead",
        entidadeId: "exportacao",
        acao: "EXPORTAR",
        depois: { total: leads.length, selecao: input.selecao.tipo, colunas: columns },
    })
    loggerFor({ companyId: ctx.companyId, userId: ctx.auth.userId }).info({ total: leads.length, colunas: columns.length }, "[funnel] Leads exportados")
    return { bytes, total: leads.length }
}
