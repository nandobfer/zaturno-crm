import { Types } from "mongoose"
import { DomainError } from "@/lib/auth/company-route"
import type { CompanyContext } from "@/lib/auth/context"
import { dbConnect } from "@/lib/db"
import { ReportFile } from "@/lib/db/models/ReportFile"
import { recordAudit } from "@/lib/audit/record"
import { loggerFor } from "@/lib/logger"
import { reportPdfKey } from "@/lib/storage/keys"
import { deleteFile, getFileUrl, uploadFile } from "@/lib/storage/s3"
import { REPORT_AUDIT_ENTITY, REPORT_PERMISSION, REPORT_URL_EXPIRES_IN, type ReportOrigin } from "../constants"
import type { ReportPdfRequest } from "../schemas"
import type { ReportFileDto } from "../types"
import { renderReportPdf } from "../pdf/render-report-pdf"
import { resolveReportBranding } from "./report-branding"
import { buildReportModel } from "./report-data"

/**
 * Geração do relatório em PDF (ZC-30): modelo pelos serviços do dashboard → identidade do tema → render em memória →
 * upload na pasta da empresa → registro em `report_files` → auditoria (`RelatorioPdf`). O download passa pela rota
 * autenticada, que confere dono, empresa e a permissão do tipo.
 */

/** Permissão do tipo (403 com mensagem clara) — a mesma da aba de onde os dados vêm. */
export function assertReportPermission(ctx: CompanyContext, tipo: ReportPdfRequest["relatorio"]): void {
    const permission = REPORT_PERMISSION[tipo]
    if (permission && !ctx.can(permission)) throw new DomainError(403, "Seu perfil não permite gerar esse relatório.", "FORBIDDEN")
}

/** Nome do arquivo no download/PDF (sem acento nem espaço, como os demais PDFs). */
export function reportFileName(titulo: string, date: Date): string {
    const slug =
        titulo
            .normalize("NFD")
            .replace(/[\u0300-\u036f]/g, "")
            .toLowerCase()
            .replace(/[^a-z0-9]+/g, "-")
            .replace(/^-+|-+$/g, "")
            .slice(0, 60) || "relatorio"
    const day = date.toISOString().slice(0, 10)
    return `${slug}-${day}.pdf`
}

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
    const log = loggerFor({ module: "reports", companyId: ctx.companyId, userId: ctx.auth.userId })
    const model = await buildReportModel(ctx, request, now)
    const branding = await resolveReportBranding(ctx.companyId)
    const meta = { geradoEm: now, geradoPor: ctx.auth.user.nome || "você", pedido: request.pedido ?? null }
    const pdf = await renderReportPdf({ model, branding, meta })

    const reportId = new Types.ObjectId()
    const nome = reportFileName(model.titulo, now)
    const key = reportPdfKey(ctx.companyId, String(reportId), nome)
    try {
        await uploadFile(key, pdf.buffer, "application/pdf")
    } catch (error) {
        log.error({ err: error, tipo: request.relatorio }, "[reports] Falha ao guardar o PDF do relatório")
        throw new DomainError(503, "Não consegui guardar o relatório agora. Tente novamente em instantes.", "REPORT_STORAGE_UNAVAILABLE")
    }

    try {
        await ReportFile.create({
            _id: reportId,
            companyId: ctx.companyId,
            userId: ctx.auth.userId,
            tipo: request.relatorio,
            titulo: model.titulo,
            filtros: model.filtros,
            periodo: model.periodo,
            arquivo: { key, nome, size: pdf.size, sha256: pdf.sha256, paginas: pdf.paginas },
            origem: options.origem,
        })
    } catch (error) {
        // Registro é o que permite baixar: sem ele o arquivo não serve para ninguém.
        try {
            await deleteFile(key)
        } catch (cleanupError) {
            log.error({ err: cleanupError, key }, "[reports] Falha ao apagar o PDF sem registro")
        }
        log.error({ err: error, tipo: request.relatorio }, "[reports] Falha ao registrar o relatório")
        throw new DomainError(500, "Não consegui registrar o relatório. Tente novamente.", "REPORT_REGISTER_FAILED")
    }

    await recordAudit({
        companyId: ctx.companyId,
        userId: ctx.auth.userId,
        authId: ctx.auth.authId,
        entidade: REPORT_AUDIT_ENTITY,
        entidadeId: String(reportId),
        acao: "CRIAR",
        depois: { tipo: request.relatorio, titulo: model.titulo, periodo: model.periodo, filtros: model.filtros, tamanho: pdf.size, paginas: pdf.paginas, sha256: pdf.sha256, origem: options.origem },
    })
    log.info({ reportId: String(reportId), tipo: request.relatorio, tamanho: pdf.size, paginas: pdf.paginas, avisos: branding.avisos.length }, "[reports] Relatório gerado")

    return {
        relatorio: { tipo: request.relatorio, titulo: model.titulo, periodo: model.periodo, resumo: model.resumo, avisos: branding.avisos },
        arquivo: { id: String(reportId), nome, tamanho: pdf.size, paginas: pdf.paginas, contentType: "application/pdf", url: await getFileUrl(key, { downloadName: nome, expiresIn: REPORT_URL_EXPIRES_IN }) },
    }
}

/**
 * URL assinada de um relatório gerado pela própria pessoa. Outra pessoa (ou outra empresa) recebe 404, como se não
 * existisse; sem a permissão do tipo hoje, 403 — perder o acesso à área tira também o arquivo antigo.
 */
export async function reportDownloadUrl(ctx: CompanyContext, id: string, download: boolean): Promise<string> {
    await dbConnect()
    if (!Types.ObjectId.isValid(id)) throw new DomainError(404, "Relatório não encontrado.")
    const report = await ReportFile.findOne({ _id: id, companyId: ctx.companyId, userId: ctx.auth.userId }).lean<{ tipo: ReportPdfRequest["relatorio"]; arquivo: { key: string; nome: string } } | null>()
    if (!report) throw new DomainError(404, "Relatório não encontrado.")
    assertReportPermission(ctx, report.tipo)
    return getFileUrl(report.arquivo.key, download ? { downloadName: report.arquivo.nome, expiresIn: REPORT_URL_EXPIRES_IN } : { expiresIn: REPORT_URL_EXPIRES_IN })
}
