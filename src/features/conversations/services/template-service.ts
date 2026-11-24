import { DomainError } from "@/lib/auth/company-route"
import type { CompanyContext } from "@/lib/auth/context"
import { WHATSAPP_NOT_CONFIGURED, WHATSAPP_NOT_CONFIGURED_MESSAGE } from "@/features/whatsapp/constants"
import { requireCompanyNumber } from "@/features/whatsapp/numbers/credentials"
import { findApprovedCompanyTemplate, listSendableCompanyTemplates } from "@/features/whatsapp/templates/template-service"
import { examplesArray } from "@/features/settings/utils/template-variables"
import type { WhatsAppTemplateDto } from "@/features/settings/types"
import type { SendableTemplateDto, SendableTemplateListDto } from "../types"

/**
 * Templates que o atendimento envia: os APROVADOS da WABA do número da conversa (ou do escolhido na Nova
 * conversa, ZC-37). Autenticação tem fluxo próprio da Meta e não é enviada pelo atendimento.
 */

export function toSendableTemplate(template: WhatsAppTemplateDto): SendableTemplateDto {
    const header = template.header
    const unsupported = template.category === "AUTHENTICATION" ? "Templates de autenticação (código) não são enviados pelo atendimento." : null
    return {
        templateId: template.templateId,
        name: template.name,
        language: template.language,
        category: template.category,
        header: !header
            ? null
            : header.format === "TEXT"
              ? { format: "TEXT", text: header.text, example: Object.values(header.examples ?? {})[0] ?? null }
              : { format: header.format, exampleUrl: header.exampleUrl ?? null },
        body: template.body.text,
        bodyExamples: examplesArray(template.body.examples),
        footer: template.footer ?? null,
        buttons: template.buttons.map((button) => {
            switch (button.type) {
                case "URL":
                    return { type: "URL" as const, text: button.text, url: button.url, ...(button.example ? { example: button.example } : {}) }
                case "PHONE_NUMBER":
                    return { type: "PHONE_NUMBER" as const, text: button.text, phoneNumber: button.phoneNumber }
                case "COPY_CODE":
                    return { type: "COPY_CODE" as const, text: "Copiar código", example: button.example }
                case "OTP":
                    return { type: "COPY_CODE" as const, text: button.text || "Copiar código" }
                default:
                    return { type: "QUICK_REPLY" as const, text: button.text }
            }
        }),
        suportado: unsupported === null,
        motivo: unsupported,
    }
}

/** Template escolhido, conferido na WABA do número (da conversa): aprovado e num formato suportado. */
export async function findSendableTemplate(ctx: CompanyContext, templateId: string, numberId?: string | null): Promise<SendableTemplateDto> {
    const found = await findApprovedCompanyTemplate(ctx.companyId, numberId, templateId)
    if (found === null) {
        // Sem número, número desativado ou faltando a escolha: o erro do número; com número, o template não existe nele.
        await requireCompanyNumber(ctx.companyId, numberId)
        throw new DomainError(404, "Template não encontrado", "TEMPLATE_NOT_FOUND")
    }
    if (found.dto.status !== "APPROVED") throw new DomainError(409, "Este template não está aprovado pela Meta e não pode ser enviado", "TEMPLATE_NOT_APPROVED")
    const dto = toSendableTemplate(found.dto)
    if (!dto.suportado) throw new DomainError(409, dto.motivo ?? "Formato de template não suportado", "TEMPLATE_NOT_SUPPORTED")
    return dto
}

/**
 * Número cujos templates a tela quer: `numero` (Nova conversa) ou o número da `conversa` (compositor, com o escopo
 * da conversa). Sem nenhum dos dois, `null` (o único ativo da empresa).
 */
export async function templateNumberFor(ctx: CompanyContext, params: URLSearchParams): Promise<string | null> {
    const numero = params.get("numero")
    if (numero) return numero
    const conversa = params.get("conversa")
    if (!conversa) return null
    const { findScopedConversation } = await import("./conversation-access")
    const conversation = await findScopedConversation(ctx, conversa)
    if (!conversation.whatsappNumberId) throw new DomainError(409, WHATSAPP_NOT_CONFIGURED_MESSAGE, WHATSAPP_NOT_CONFIGURED)
    return String(conversation.whatsappNumberId)
}

/** Aprovados da WABA do número para o compositor e a Nova conversa. Sem número: 409 "não configurado". */
export async function listSendableTemplates(ctx: CompanyContext, numberId?: string | null): Promise<SendableTemplateListDto> {
    if (!ctx.can("conversations.send_template")) throw new DomainError(403, "Você não tem permissão para enviar templates")
    const list = await listSendableCompanyTemplates(ctx, false, numberId)
    if (!list.registrationId) throw new DomainError(409, WHATSAPP_NOT_CONFIGURED_MESSAGE, WHATSAPP_NOT_CONFIGURED)
    return {
        registrationId: list.registrationId,
        templates: list.templates.map(toSendableTemplate).sort((a, b) => Number(b.suportado) - Number(a.suportado) || a.name.localeCompare(b.name, "pt-BR")),
    }
}
