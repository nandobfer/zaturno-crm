import { randomUUID } from "node:crypto"
import { DomainError } from "@/lib/auth/company-route"
import type { CompanyContext } from "@/lib/auth/context"
import { campaignHeaderMediaPrefix, isCampaignHeaderMediaKey, safeFileName } from "@/lib/storage/keys"
import { loggerFor } from "@/lib/logger"
import { getFileUrl, getUploadUrl } from "@/lib/storage/s3"
import { validateMediaFile, type SendableMediaType } from "@/features/conversations/utils/media-rules"
import type { WhatsAppTemplateDto } from "@/features/settings/types"
import type { HeaderMediaUploadInput } from "../schemas"
import type { CampaignTemplateListDto } from "../types"
import { listSendableCompanyTemplates } from "@/features/whatsapp/templates/template-service"
import { templateMappingIssues, type CampaignTemplateValue } from "../utils/template-variables"

/**
 * Templates da etapa WhatsApp da campanha e da Nova conversa do Atendimento (o mapa de variáveis
 * é o mesmo): os APROVADOS (Marketing/Utilidade) da WABA do número escolhido (ZC-37; sem número informado,
 * o único ativo da empresa). Sem número ativo: lista vazia com "O WhatsApp não está configurado para esta
 * empresa." em `syncError`. A permissão fica em cada rota.
 */

const storageNotConfigured = () =>
    new DomainError(409, "O storage de arquivos não está configurado. Peça a um administrador para configurá-lo em Administração › Integrações.", "STORAGE_NOT_CONFIGURED")

export async function listApprovedTemplates(ctx: CompanyContext, refresh = false, numberId?: string | null): Promise<CampaignTemplateListDto> {
    return listSendableCompanyTemplates(ctx, refresh, numberId)
}

export const listCampaignTemplates = listApprovedTemplates

/**
 * Confere, ao enviar para aprovação e ao aprovar, que o template continua aprovado no número de
 * envio, visível para a empresa e com o mapeamento completo.
 */
export async function assertCampaignTemplate(ctx: CompanyContext, value: CampaignTemplateValue | null, numberId?: string | null): Promise<WhatsAppTemplateDto> {
    if (!value) throw new DomainError(409, "Escolha o template do WhatsApp na etapa WhatsApp.", "NO_TEMPLATE")
    const { templates } = await listCampaignTemplates(ctx, false, numberId)
    const template = templates.find((item) => item.templateId === value.templateId)
    if (!template) {
        loggerFor({ companyId: ctx.companyId, userId: ctx.auth.userId }).warn({ templateId: value.templateId, nome: value.nome }, "[campaigns] Template indisponível para a empresa")
        throw new DomainError(409, `O template "${value.nome}" não está disponível para esta empresa. Escolha outro na etapa WhatsApp.`, "TEMPLATE_UNAVAILABLE")
    }
    if (value.midiaCabecalho && !isCampaignHeaderMediaKey(value.midiaCabecalho.storageKey, ctx.companyId)) {
        throw new DomainError(422, "Arquivo do cabeçalho inválido. Envie o arquivo novamente.", "TEMPLATE_INCOMPLETE")
    }
    const issues = templateMappingIssues(template, value)
    if (issues.length) throw new DomainError(422, `Complete o template na etapa WhatsApp: ${issues[0]}.`, "TEMPLATE_INCOMPLETE", { issues })
    return template
}

const FORMAT_MEDIA: Record<HeaderMediaUploadInput["format"], SendableMediaType> = { IMAGE: "image", VIDEO: "video", DOCUMENT: "document" }

/** URL de PUT para o navegador subir o arquivo do cabeçalho direto ao storage (regras de mídia do WhatsApp). */
export async function createHeaderMediaUploadUrl(ctx: CompanyContext, input: HeaderMediaUploadInput): Promise<{ uploadUrl: string; storageKey: string; mimeType: string }> {
    const check = validateMediaFile({ mimeType: input.mimeType, fileName: input.fileName, size: input.fileSize }, FORMAT_MEDIA[input.format])
    if (!check.ok) throw new DomainError(422, check.message, "MEDIA_NOT_ALLOWED")
    const storageKey = `${campaignHeaderMediaPrefix(ctx.companyId)}${randomUUID()}-${safeFileName(input.fileName)}`
    try {
        return { uploadUrl: await getUploadUrl(storageKey, check.mimeType, undefined, "browser", input.fileSize), storageKey, mimeType: check.mimeType }
    } catch {
        throw storageNotConfigured()
    }
}

/** URL assinada de leitura do arquivo do cabeçalho (só chaves da própria empresa). */
export async function headerMediaUrl(ctx: CompanyContext, storageKey: string): Promise<string> {
    if (!isCampaignHeaderMediaKey(storageKey, ctx.companyId)) throw new DomainError(404, "Arquivo não encontrado", "MEDIA_NOT_FOUND")
    try {
        return await getFileUrl(storageKey)
    } catch {
        throw storageNotConfigured()
    }
}
