import type { CompanyContext } from "@/lib/auth/context"
import { dbConnect } from "@/lib/db"
import { REPORT_AUDIT_ENTITY, type ReportOrigin } from "../constants"
import type { ReportPdfRequest } from "../schemas"
import type { ReportFileDto } from "../types"
import { renderReportPdf } from "../pdf/render-report-pdf"
import { resolveReportBranding } from "./report-branding"
import { buildReportModel } from "./report-data"
import { assertReportPermission, reportFileName, requiredPermissions, storeReportFile } from "./report-file-service"

/**
 * Geração do relatório em PDF (ZC-30): modelo pelos serviços do dashboard → identidade do tema → render em memória →
 * upload na pasta da empresa → registro em `report_files` → auditoria (`RelatorioPdf`), pelas etapas comuns de
 * `report-file-service`. O download passa pela rota autenticada, que confere dono, empresa e a permissão do tipo.
 */

export interface GeneratedReport {
    relatorio: { tipo: ReportPdfRequest["relatorio"]; titulo: string; periodo: string | null; resumo: string; avisos: string[] }
    arquivo: ReportFileDto & { url: string }
}

interface GenerateOptions {
    origem: ReportOrigin
    /** Data/hora de geração (testes fixam). */
    now?: Date
}

/** Gera, guarda e registra o relatório; devolve o DTO do arquivo com uma URL curta. */
export async function generateReportPdf(ctx: CompanyContext, request: ReportPdfRequest, options: GenerateOptions): Promise<GeneratedReport> {
    assertReportPermission(ctx, request.relatorio)
    await dbConnect()
    const now = options.now ?? new Date()
    const model = await buildReportModel(ctx, request, now)
    const branding = await resolveReportBranding(ctx.companyId)
    const meta = { geradoEm: now, geradoPor: ctx.auth.user.nome || "você", pedido: request.pedido ?? null }
    const pdf = await renderReportPdf({ model, branding, meta })

    const { sha256: _sha, ...arquivo } = await storeReportFile(ctx, {
        tipo: request.relatorio,
        formato: "pdf",
        model,
        permissoes: requiredPermissions(model.secoes.map((section) => (section.tipo === "tabela" ? section : {}))),
        nome: reportFileName(model.titulo, now),
        buffer: pdf.buffer,
        paginas: pdf.paginas,
        origem: options.origem,
        auditEntity: REPORT_AUDIT_ENTITY,
        auditExtra: { paginas: pdf.paginas },
        label: "PDF do relatório",
    })
    void _sha

    return { relatorio: { tipo: request.relatorio, titulo: model.titulo, periodo: model.periodo, resumo: model.resumo, avisos: branding.avisos }, arquivo }
}
