import { DomainError } from "@/lib/auth/company-route"
import type { CompanyContext } from "@/lib/auth/context"
import { WHATSAPP_IN_DEVELOPMENT } from "@/features/whatsapp/outbound"
import type { SendableTemplateDto } from "../types"

/**
 * Templates que o atendimento envia (EVO-04). Os templates do WhatsApp estão em desenvolvimento
 * (serão reconstruídos no produto): nenhum template pode ser conferido nem enviado por enquanto.
 */
export async function findSendableTemplate(ctx: CompanyContext, templateId: string): Promise<SendableTemplateDto> {
    void ctx
    void templateId
    throw new DomainError(409, "Envio de template em desenvolvimento", WHATSAPP_IN_DEVELOPMENT)
}
