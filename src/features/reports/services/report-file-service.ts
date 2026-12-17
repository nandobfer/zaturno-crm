import { createHash } from "node:crypto"
import { Types } from "mongoose"
import { DomainError } from "@/lib/auth/company-route"
import type { CompanyContext } from "@/lib/auth/context"
import { currentAuditOrigin } from "@/lib/auth/token-principal-store"
import { dbConnect } from "@/lib/db"
import { ReportFile } from "@/lib/db/models/ReportFile"
import { recordAudit } from "@/lib/audit/record"
import { loggerFor } from "@/lib/logger"
import { reportFileKey } from "@/lib/storage/keys"
import { deleteFile, getFileUrl, uploadFile } from "@/lib/storage/s3"
import { REPORT_CONTENT_TYPES, REPORT_PERMISSION, REPORT_URL_EXPIRES_IN, type ReportFileFormat, type ReportOrigin, type ReportType } from "../constants"
import type { PermissionKey } from "@/lib/permissions/catalog"
import type { ReportFileDto, ReportModel } from "../types"
import { isoDayBr } from "../utils/format"

/**
 * Etapas comuns aos arquivos de relatório (PDF da ZC-30, XLSX e CSV da ZC-89): permissão do tipo, nome do arquivo,
 * upload na pasta da empresa, registro em `report_files`, auditoria, log e a URL assinada do download (só para quem
 * gerou, na empresa, com a permissão do tipo hoje).
 */

/** Permissão do tipo (403 com mensagem clara) — a mesma da aba de onde os dados vêm. */
export function assertReportPermission(ctx: CompanyContext, tipo: ReportType): void {
    const permission = REPORT_PERMISSION[tipo]
    if (permission && !ctx.can(permission)) throw new DomainError(403, "Seu perfil não permite gerar esse relatório.", "FORBIDDEN")
}

/** Texto sem acento nem espaço, para nomes de arquivo. */
const slugify = (text: string) =>
    text
        .normalize("NFD")
        .replace(/[\u0300-\u036f]/g, "")
        .toLowerCase()
        .replace(/[^a-z0-9]+/g, "-")
        .replace(/^-+|-+$/g, "")

/** Nome do arquivo: assunto e o sufixo (dia da geração no PDF; período na planilha), sem acento nem espaço. */
export function reportFileName(titulo: string, suffix: Date | string, ext: ReportFileFormat = "pdf"): string {
    const slug = slugify(titulo).slice(0, 60) || "relatorio"
    const tail = typeof suffix === "string" ? suffix : suffix.toISOString().slice(0, 10)
    return `${slug}-${tail}.${ext}`
}

const lastDayOfMonth = (day: string) => {
    const [year, month] = day.split("-").map(Number)
    return `${day.slice(0, 7)}-${String(new Date(Date.UTC(year!, month!, 0)).getUTCDate()).padStart(2, "0")}`
}

/**
 * Período no nome da planilha (ZC-89): mês (`2026-11`) quando cobre o mês inteiro ou o mês corrente até hoje;
 * intervalo (`2026-10-25-a-2026-11-23`) nos demais; um dia só, o dia; sem recorte, o dia da geração.
 */
export function periodFileKey(intervalo: ReportModel["intervalo"], now: Date): string {
    if (!intervalo) return isoDayBr(now) ?? now.toISOString().slice(0, 10)
    const [de, ate] = intervalo.de <= intervalo.ate ? [intervalo.de, intervalo.ate] : [intervalo.ate, intervalo.de]
    const month = de.slice(0, 7)
    if (de.endsWith("-01") && ate.slice(0, 7) === month && (ate === lastDayOfMonth(de) || ate === isoDayBr(now))) return month
    if (de === ate) return de
    return `${de}-a-${ate}`
}

/** Permissões extras (sem repetir) das seções que entram no arquivo. */
export const requiredPermissions = (sections: ReadonlyArray<{ exige?: PermissionKey | null }>): PermissionKey[] => [...new Set(sections.flatMap((section) => (section.exige ? [section.exige] : [])))]

/** Origem do registro: MCP com token, assistente com o marcador do turno, ou a própria interface. */
export function reportOriginOf(): ReportOrigin {
    const origin = currentAuditOrigin()
    return origin?.canal === "mcp" ? "mcp" : origin?.canal === "assistente" ? "assistente" : "interface"
}

export interface StoreReportFileInput {
    tipo: ReportType
    formato: ReportFileFormat
    model: Pick<ReportModel, "titulo" | "filtros" | "periodo">
    /**
     * Permissões além da do tipo que as seções QUE ENTRARAM no arquivo exigem (ex.: ranking), gravadas no registro e
     * conferidas a cada download. Um CSV de outra tabela não as herda.
     */
    permissoes: PermissionKey[]
    nome: string
    buffer: Buffer
    paginas?: number | null
    linhas?: number | null
    origem: ReportOrigin
    /** Entidade da auditoria (`RelatorioPdf`, `RelatorioPlanilha`) e metadados extras (nunca os dados). */
    auditEntity: string
    auditExtra?: Record<string, unknown>
    /** Rótulo do log ("PDF do relatório", "planilha do relatório"). */
    label: string
}

/** Guarda, registra e audita o arquivo; devolve o DTO com uma URL curta. */
export async function storeReportFile(ctx: CompanyContext, input: StoreReportFileInput): Promise<ReportFileDto & { url: string; sha256: string }> {
    await dbConnect()
    const log = loggerFor({ module: "reports", companyId: ctx.companyId, userId: ctx.auth.userId })
    const contentType = REPORT_CONTENT_TYPES[input.formato]
    const sha256 = createHash("sha256").update(input.buffer).digest("hex")
    const size = input.buffer.length
    const reportId = new Types.ObjectId()
    const key = reportFileKey(ctx.companyId, String(reportId), input.nome)
    try {
        await uploadFile(key, input.buffer, contentType)
    } catch (error) {
        log.error({ err: error, tipo: input.tipo, formato: input.formato }, `[reports] Falha ao guardar o ${input.label}`)
        throw new DomainError(503, "Não consegui guardar o relatório agora. Tente novamente em instantes.", "REPORT_STORAGE_UNAVAILABLE")
    }

    try {
        await ReportFile.create({
            _id: reportId,
            companyId: ctx.companyId,
            userId: ctx.auth.userId,
            tipo: input.tipo,
            formato: input.formato,
            titulo: input.model.titulo,
            filtros: input.model.filtros,
            periodo: input.model.periodo,
            permissoes: input.permissoes,
            arquivo: { key, nome: input.nome, size, sha256, contentType, paginas: input.paginas ?? null, linhas: input.linhas ?? null },
            origem: input.origem,
        })
    } catch (error) {
        // Registro é o que permite baixar: sem ele o arquivo não serve para ninguém.
        try {
            await deleteFile(key)
        } catch (cleanupError) {
            log.error({ err: cleanupError, key }, "[reports] Falha ao apagar o arquivo sem registro")
        }
        log.error({ err: error, tipo: input.tipo, formato: input.formato }, "[reports] Falha ao registrar o relatório")
        throw new DomainError(500, "Não consegui registrar o relatório. Tente novamente.", "REPORT_REGISTER_FAILED")
    }

    await recordAudit({
        companyId: ctx.companyId,
        userId: ctx.auth.userId,
        authId: ctx.auth.authId,
        entidade: input.auditEntity,
        entidadeId: String(reportId),
        acao: "CRIAR",
        depois: { tipo: input.tipo, titulo: input.model.titulo, periodo: input.model.periodo, filtros: input.model.filtros, tamanho: size, sha256, origem: input.origem, ...input.auditExtra },
    })
    log.info({ reportId: String(reportId), tipo: input.tipo, formato: input.formato, tamanho: size, paginas: input.paginas ?? null, linhas: input.linhas ?? null }, "[reports] Relatório gerado")

    const url = await getFileUrl(key, { downloadName: input.nome, expiresIn: REPORT_URL_EXPIRES_IN })
    return { id: String(reportId), nome: input.nome, tamanho: size, paginas: input.paginas ?? null, formato: input.formato, contentType, url, sha256 }
}

/**
 * URL assinada de um relatório gerado pela própria pessoa, em qualquer formato. Outra pessoa (ou outra empresa) recebe
 * 404, como se não existisse; sem a permissão do tipo hoje, 403 — perder o acesso à área tira também o arquivo antigo.
 */
export async function reportDownloadUrl(ctx: CompanyContext, id: string, download: boolean): Promise<string> {
    await dbConnect()
    if (!Types.ObjectId.isValid(id)) throw new DomainError(404, "Relatório não encontrado.")
    const report = await ReportFile.findOne({ _id: id, companyId: ctx.companyId, userId: ctx.auth.userId }).lean<{ tipo: ReportType; permissoes?: PermissionKey[]; arquivo: { key: string; nome: string } } | null>()
    if (!report) throw new DomainError(404, "Relatório não encontrado.")
    assertReportPermission(ctx, report.tipo)
    // Permissões que os dados do arquivo exigiram além da do tipo (ex.: ranking): quem perdeu uma delas não baixa mais.
    if ((report.permissoes ?? []).some((permission) => !ctx.can(permission))) throw new DomainError(403, "Seu perfil não permite mais baixar esse relatório.", "FORBIDDEN")
    return getFileUrl(report.arquivo.key, download ? { downloadName: report.arquivo.nome, expiresIn: REPORT_URL_EXPIRES_IN } : { expiresIn: REPORT_URL_EXPIRES_IN })
}
