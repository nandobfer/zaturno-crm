import type { CompanyContext } from "@/lib/auth/context"
import { dbConnect } from "@/lib/db"
import { PLANILHA_LIMITS, REPORT_SPREADSHEET_AUDIT_ENTITY, type ReportOrigin } from "../constants"
import type { ReportSpreadsheetRequest } from "../schemas"
import type { ReportSpreadsheetResponse, SpreadsheetSheetInfo } from "../types"
import { renderCsv } from "../spreadsheet/render-csv"
import { renderXlsx } from "../spreadsheet/render-xlsx"
import { buildSpreadsheetPlan, pickCsvTable, sheetInfo } from "../spreadsheet/sheet-model"
import { buildReportModel } from "./report-data"
import type { PermissionKey } from "@/lib/permissions/catalog"
import { assertReportPermission, periodFileKey, reportFileName, requiredPermissions, storeReportFile } from "./report-file-service"

/**
 * Planilha do relatório (ZC-89): o mesmo modelo do PDF (mesmos serviços da tela, mesmos números) → abas → XLSX ou CSV
 * em memória → upload na pasta da empresa → registro em `report_files` → auditoria (`RelatorioPlanilha`). O download é
 * o comum aos formatos (`GET /api/{slug}/reports/{id}/download`).
 */

interface GenerateOptions {
    origem: ReportOrigin
    /** Data/hora de geração (testes fixam). */
    now?: Date
}

export async function generateReportSpreadsheet(ctx: CompanyContext, request: ReportSpreadsheetRequest, options: GenerateOptions): Promise<ReportSpreadsheetResponse> {
    assertReportPermission(ctx, request.relatorio)
    await dbConnect()
    const now = options.now ?? new Date()
    const model = await buildReportModel(ctx, request, now, { linhasPaginadas: PLANILHA_LIMITS.linhasPorTabela })
    const meta = { geradoEm: now, geradoPor: ctx.auth.user.nome || "você", pedido: request.pedido ?? null }
    const plan = buildSpreadsheetPlan(model, meta, { colunas: request.colunas })

    let buffer: Buffer
    let abas: SpreadsheetSheetInfo[]
    let avisos = plan.avisos
    // Permissões extras só das abas que entram no arquivo (o CSV leva uma tabela só).
    let permissoes: PermissionKey[]
    if (request.formato === "csv") {
        const picked = pickCsvTable(plan, request.secao)
        buffer = renderCsv(picked.tabela)
        abas = [sheetInfo(picked.tabela)]
        avisos = [...avisos, ...picked.avisos]
        permissoes = requiredPermissions([picked.tabela])
    } else {
        buffer = renderXlsx(plan)
        abas = plan.abas.map(sheetInfo)
        permissoes = requiredPermissions(plan.abas)
    }
    const linhas = abas.reduce((sum, sheet) => sum + sheet.linhas, 0)

    const { sha256: _sha, ...arquivo } = await storeReportFile(ctx, {
        tipo: request.relatorio,
        formato: request.formato,
        model,
        permissoes,
        nome: reportFileName(model.titulo, periodFileKey(model.intervalo, now), request.formato),
        buffer,
        linhas,
        origem: options.origem,
        auditEntity: REPORT_SPREADSHEET_AUDIT_ENTITY,
        auditExtra: { formato: request.formato, abas, linhas },
        label: "planilha do relatório",
    })
    void _sha

    return {
        relatorio: { tipo: request.relatorio, titulo: model.titulo, periodo: model.periodo, filtros: model.filtros, resumo: model.resumo, avisos, formato: request.formato, abas },
        arquivo,
    }
}
