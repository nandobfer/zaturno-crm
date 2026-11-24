import { Types } from "mongoose"
import { dbConnect } from "@/lib/db"
import { PortfolioSettings, type IMorningSummaryTemplate } from "@/lib/db/models/PortfolioSettings"
import { recordAudit } from "@/lib/audit/record"
import { DomainError } from "@/lib/auth/company-route"
import type { CompanyContext } from "@/lib/auth/context"
import { loggerFor } from "@/lib/logger"
import { listApprovedTemplates } from "@/features/campaigns/services/campaign-template-service"
import { publishPortfoliosChanged } from "@/features/portfolios/services/events"
import type { TemplateButtonDto } from "@/features/settings/types"
import { mediaHeaderFormat, type VariableSource } from "@/features/whatsapp/template-mapping/utils/variables"
import { MORNING_SUMMARY_DEFAULTS } from "../constants"
import type { MorningSummarySettingsData } from "../schemas"
import type { MorningSummarySettingsDto } from "../types"
import type { MorningSummarySourceType } from "../utils/morning-summary-catalog"
import { morningSummaryMappingIssues } from "../utils/morning-summary-text"
import { requireCompanyNumber } from "@/features/whatsapp/numbers/credentials"
import { sendingNumberProblem } from "@/features/whatsapp/numbers/sending-number"

/**
 * Configurações › Carteira › Resumo matinal (issue #90): ligado, horário, dias, o número de envio (ZC-37) e o
 * template aprovado da WABA desse número (cópia do formato + mapa de variáveis, usada pela rotina sem consultar a
 * lista de templates). Sem documento, vale o padrão: ligado, 07:00, de segunda a sexta, sem número e sem template.
 */

type Variables = Record<string, VariableSource<MorningSummarySourceType>>

function toDto(template: IMorningSummaryTemplate | null | undefined): MorningSummarySettingsDto["template"] {
    if (!template) return null
    return {
        templateId: template.templateId,
        name: template.name,
        language: template.language,
        header: template.header,
        body: template.body,
        buttons: template.buttons as TemplateButtonDto[],
        variaveis: template.variaveis as Variables,
    }
}

export async function getMorningSummarySettings(companyId: string): Promise<MorningSummarySettingsDto> {
    await dbConnect()
    const stored = (await PortfolioSettings.findOne({ companyId }).select("resumoMatinal").lean())?.resumoMatinal
    const whatsappNumberId = stored?.whatsappNumberId ? String(stored.whatsappNumberId) : null
    const check = await sendingNumberProblem(companyId, whatsappNumberId)
    const avisoNumero = check.ok || (stored?.ativo ?? MORNING_SUMMARY_DEFAULTS.ativo) === false ? null : check.problema
    if (!stored) return { ...MORNING_SUMMARY_DEFAULTS, dias: [...MORNING_SUMMARY_DEFAULTS.dias], whatsappNumberId: null, template: null, avisoNumero }
    return {
        ativo: stored.ativo ?? MORNING_SUMMARY_DEFAULTS.ativo,
        horario: stored.horario || MORNING_SUMMARY_DEFAULTS.horario,
        dias: stored.dias?.length ? [...stored.dias] : [...MORNING_SUMMARY_DEFAULTS.dias],
        whatsappNumberId,
        template: toDto(stored.template),
        avisoNumero,
    }
}

const templateUnavailable = () => new DomainError(409, "O template escolhido não está mais aprovado no número de envio. Escolha outro.", "TEMPLATE_UNAVAILABLE")

/** Confere o template na WABA do número de envio e devolve a cópia que fica gravada. */
async function resolveTemplate(ctx: CompanyContext, input: NonNullable<MorningSummarySettingsData["template"]>, numberId: string | null): Promise<IMorningSummaryTemplate> {
    const { templates } = await listApprovedTemplates(ctx, false, numberId)
    const template = templates.find((item) => item.templateId === input.templateId)
    if (!template) throw templateUnavailable()
    if (mediaHeaderFormat(template)) throw new DomainError(422, "Escolha um template sem imagem, vídeo ou documento no cabeçalho.", "TEMPLATE_MEDIA_HEADER")
    const variaveis = input.variaveis as Variables
    const issues = morningSummaryMappingIssues(template, variaveis)
    if (issues.length) throw new DomainError(422, `Complete o template: ${issues[0]}.`, "TEMPLATE_INCOMPLETE", { issues })
    return {
        templateId: template.templateId,
        name: template.name,
        language: template.language,
        header: template.header?.format === "TEXT" ? { format: "TEXT", text: template.header.text } : null,
        body: { text: template.body.text },
        buttons: template.buttons,
        variaveis,
    }
}

export async function saveMorningSummarySettings(ctx: CompanyContext, input: MorningSummarySettingsData): Promise<MorningSummarySettingsDto> {
    const before = await getMorningSummarySettings(ctx.companyId)
    // Número escolhido: da empresa e ativo (desativado ou de outra empresa → erro antes de gravar).
    if (input.whatsappNumberId) await requireCompanyNumber(ctx.companyId, input.whatsappNumberId)
    // Template igual ao gravado, no mesmo número e com o mesmo mapa: não consulta a lista de templates de novo.
    const sameTemplate =
        before.template &&
        input.template &&
        before.whatsappNumberId === input.whatsappNumberId &&
        before.template.templateId === input.template.templateId &&
        JSON.stringify(before.template.variaveis) === JSON.stringify(input.template.variaveis)
    const template = input.template ? (sameTemplate ? (before.template as unknown as IMorningSummaryTemplate) : await resolveTemplate(ctx, input.template, input.whatsappNumberId)) : null
    const whatsappNumberId = input.whatsappNumberId ? new Types.ObjectId(input.whatsappNumberId) : null
    const next = { ativo: input.ativo, horario: input.horario, dias: input.dias, whatsappNumberId, template }
    await PortfolioSettings.updateOne({ companyId: new Types.ObjectId(ctx.companyId) }, { $set: { resumoMatinal: next, updatedAt: new Date() } }, { upsert: true })
    const summary = (value: MorningSummarySettingsDto | typeof next) => ({
        ativo: value.ativo,
        horario: value.horario,
        dias: value.dias,
        whatsappNumberId: value.whatsappNumberId ? String(value.whatsappNumberId) : null,
        template: value.template ? value.template.name : null,
    })
    await recordAudit({ companyId: ctx.companyId, userId: ctx.auth.userId, authId: ctx.auth.authId, entidade: "ConfiguracaoCarteira", entidadeId: ctx.companyId, acao: "ATUALIZAR", antes: { resumoMatinal: summary(before) }, depois: { resumoMatinal: summary(next) } })
    loggerFor({ companyId: ctx.companyId, userId: ctx.auth.userId }).info({ resumoMatinal: summary(next) }, "[carteira] Resumo matinal alterado")
    await publishPortfoliosChanged(ctx.companyId, null, "configuracao")
    return { ativo: next.ativo, horario: next.horario, dias: next.dias, whatsappNumberId: input.whatsappNumberId, template: toDto(template), avisoNumero: null }
}
