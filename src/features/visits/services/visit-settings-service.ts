import { Types } from "mongoose"
import { dbConnect } from "@/lib/db"
import { PortfolioSettings, type IMorningSummaryTemplate, type IVisitSettings } from "@/lib/db/models/PortfolioSettings"
import { recordAudit } from "@/lib/audit/record"
import { DomainError } from "@/lib/auth/company-route"
import type { CompanyContext } from "@/lib/auth/context"
import { loggerFor } from "@/lib/logger"
import { publishCompanyEvent } from "@/lib/pusher/channels"
import { listApprovedTemplates } from "@/features/campaigns/services/campaign-template-service"
import { publishPortfoliosChanged } from "@/features/portfolios/services/events"
import type { TemplateButtonDto } from "@/features/settings/types"
import { mediaHeaderFormat, type VariableSource } from "@/features/whatsapp/template-mapping/utils/variables"
import { DEFAULT_NO_SALE_REASONS, VISIT_DEFAULTS, VISIT_FIELD_TYPES, VISIT_SETTINGS_EVENT, type VisitFieldType } from "../constants"
import type { VisitSettingsData } from "../schemas"
import type { VisitConfigDto, VisitReminderTemplateDto, VisitSettingsDto } from "../types"
import { visitReminderMappingIssues, type VisitReminderSourceType } from "../utils/visit-reminder"
import { requireCompanyNumber } from "@/features/whatsapp/numbers/credentials"
import { sendingNumberProblem } from "@/features/whatsapp/numbers/sending-number"

/**
 * Configurações › Carteira › Visitas (issue #51): ligado (padrão: desligado), raio do check-in, ciclo por
 * importância, motivos de "Sem venda", formulário da visita, o número de envio (ZC-37) e o template do lembrete
 * da visita esquecida (da WABA desse número). Desligar não apaga as visitas registradas.
 */

type Variables = Record<string, VariableSource<VisitReminderSourceType>>

function templateDto(template: IMorningSummaryTemplate | null | undefined): VisitReminderTemplateDto | null {
    if (!template) return null
    return { templateId: template.templateId, name: template.name, language: template.language, header: template.header, body: template.body, buttons: template.buttons as TemplateButtonDto[], variaveis: template.variaveis as Variables }
}

export const defaultVisitSettings = (): VisitSettingsDto => ({
    ativo: VISIT_DEFAULTS.ativo,
    raioMetros: VISIT_DEFAULTS.raioMetros,
    checkinAtrasado: VISIT_DEFAULTS.checkinAtrasado,
    ciclo: { ...VISIT_DEFAULTS.ciclo },
    motivosSemVenda: DEFAULT_NO_SALE_REASONS.map((item) => ({ ...item })),
    formulario: [],
    lembreteTemplate: null,
    whatsappNumberId: null,
})

export function visitSettingsFrom(stored: IVisitSettings | null | undefined): VisitSettingsDto {
    const defaults = defaultVisitSettings()
    if (!stored) return defaults
    return {
        ativo: stored.ativo === true,
        raioMetros: stored.raioMetros || defaults.raioMetros,
        checkinAtrasado: stored.checkinAtrasado === true,
        ciclo: { ...defaults.ciclo, ...(stored.ciclo ?? {}) },
        motivosSemVenda: stored.motivosSemVenda?.length ? stored.motivosSemVenda.map((item) => ({ id: item.id, nome: item.nome })) : defaults.motivosSemVenda,
        formulario: (stored.formulario ?? [])
            .filter((field) => (VISIT_FIELD_TYPES as readonly string[]).includes(field.tipo))
            .map((field) => ({ id: field.id, nome: field.nome, tipo: field.tipo as VisitFieldType, obrigatorio: field.obrigatorio === true, opcoes: [...(field.opcoes ?? [])] })),
        lembreteTemplate: templateDto(stored.lembreteTemplate),
        whatsappNumberId: stored.whatsappNumberId ? String(stored.whatsappNumberId) : null,
    }
}

export async function getVisitSettings(companyId: string): Promise<VisitSettingsDto> {
    await dbConnect()
    const stored = (await PortfolioSettings.findOne({ companyId }).select("visitas").lean())?.visitas
    const settings = visitSettingsFrom(stored)
    if (!settings.ativo) return { ...settings, avisoNumero: null }
    const check = await sendingNumberProblem(companyId, settings.whatsappNumberId)
    return { ...settings, avisoNumero: check.ok ? null : check.problema }
}

/** Configuração para quem visita (sem o template do lembrete). */
export async function getVisitConfig(companyId: string): Promise<VisitConfigDto> {
    const settings = await getVisitSettings(companyId)
    const { lembreteTemplate, whatsappNumberId, avisoNumero, ...config } = settings
    void lembreteTemplate
    void whatsappNumberId
    void avisoNumero
    return config
}

export const visitsDisabled = () => new DomainError(422, "Visitas está desligado nesta empresa. Ligue em Configurações › Carteira › Visitas.", "VISITS_DISABLED")

/** Visitas ligado na empresa (ações de check-in, check-out e o tipo Visita na Agenda). */
export async function assertVisitsEnabled(companyId: string): Promise<VisitSettingsDto> {
    const settings = await getVisitSettings(companyId)
    if (!settings.ativo) throw visitsDisabled()
    return settings
}

async function resolveTemplate(ctx: CompanyContext, input: NonNullable<VisitSettingsData["lembreteTemplate"]>, numberId: string | null): Promise<IMorningSummaryTemplate> {
    const { templates } = await listApprovedTemplates(ctx, false, numberId)
    const template = templates.find((item) => item.templateId === input.templateId)
    if (!template) throw new DomainError(409, "O template escolhido não está mais aprovado no número de envio. Escolha outro.", "TEMPLATE_UNAVAILABLE")
    if (mediaHeaderFormat(template)) throw new DomainError(422, "Escolha um template sem imagem, vídeo ou documento no cabeçalho.", "TEMPLATE_MEDIA_HEADER")
    const variaveis = input.variaveis as Variables
    const issues = visitReminderMappingIssues(template, variaveis)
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

const summary = (value: VisitSettingsDto) => ({
    ativo: value.ativo,
    raioMetros: value.raioMetros,
    checkinAtrasado: value.checkinAtrasado,
    ciclo: value.ciclo,
    motivosSemVenda: value.motivosSemVenda.map((item) => item.nome),
    formulario: value.formulario.map((field) => `${field.nome} (${field.tipo}${field.obrigatorio ? ", obrigatório" : ""})`),
    lembreteTemplate: value.lembreteTemplate?.name ?? null,
    whatsappNumberId: value.whatsappNumberId,
})

export async function saveVisitSettings(ctx: CompanyContext, input: VisitSettingsData): Promise<VisitSettingsDto> {
    const before = await getVisitSettings(ctx.companyId)
    // Número escolhido: da empresa e ativo (desativado ou de outra empresa → erro antes de gravar).
    if (input.whatsappNumberId) await requireCompanyNumber(ctx.companyId, input.whatsappNumberId)
    // Template igual ao gravado, no mesmo número e com o mesmo mapa: não consulta a lista de templates de novo.
    const sameTemplate =
        before.lembreteTemplate &&
        input.lembreteTemplate &&
        before.whatsappNumberId === input.whatsappNumberId &&
        before.lembreteTemplate.templateId === input.lembreteTemplate.templateId &&
        JSON.stringify(before.lembreteTemplate.variaveis) === JSON.stringify(input.lembreteTemplate.variaveis)
    const template = input.lembreteTemplate
        ? sameTemplate
            ? (before.lembreteTemplate as unknown as IMorningSummaryTemplate)
            : await resolveTemplate(ctx, input.lembreteTemplate, input.whatsappNumberId)
        : null
    const next: IVisitSettings = {
        ativo: input.ativo,
        raioMetros: input.raioMetros,
        checkinAtrasado: input.checkinAtrasado,
        ciclo: input.ciclo,
        motivosSemVenda: input.motivosSemVenda,
        formulario: input.formulario,
        lembreteTemplate: template,
        whatsappNumberId: input.whatsappNumberId ? new Types.ObjectId(input.whatsappNumberId) : null,
    }
    await PortfolioSettings.updateOne({ companyId: new Types.ObjectId(ctx.companyId) }, { $set: { visitas: next, updatedAt: new Date() } }, { upsert: true })
    const saved = visitSettingsFrom(next)
    await recordAudit({ companyId: ctx.companyId, userId: ctx.auth.userId, authId: ctx.auth.authId, entidade: "ConfiguracaoCarteira", entidadeId: ctx.companyId, acao: "ATUALIZAR", antes: { visitas: summary(before) }, depois: { visitas: summary(saved) } })
    loggerFor({ companyId: ctx.companyId, userId: ctx.auth.userId }).info({ visitas: { ativo: saved.ativo, raioMetros: saved.raioMetros } }, "[visitas] Configuração alterada")
    await publishCompanyEvent({ companyId: ctx.companyId, filialId: null, event: VISIT_SETTINGS_EVENT, payload: { ativo: saved.ativo } })
    if (before.ativo !== saved.ativo || JSON.stringify(before.ciclo) !== JSON.stringify(saved.ciclo)) await publishPortfoliosChanged(ctx.companyId, null, "configuracao")
    return saved
}
