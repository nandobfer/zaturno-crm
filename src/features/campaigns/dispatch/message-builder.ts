import type { ICampaign } from "@/lib/db/models/Campaign"
import type { WhatsAppTemplateDto } from "@/features/settings/types"
import type { OutboundInstruction } from "@/features/whatsapp/outbound"
import { getFileUrl } from "@/lib/storage/s3"
import { commonParameters, recipientParameters, renderCommon, renderWithSources, type CampaignTemplateValue, type RecipientData, type TemplateParameters } from "../utils/template-variables"
import { loadFixedData } from "../services/dispatch-data"

/**
 * Mensagem de template de uma campanha: parte comum (variáveis fixas, link do cabeçalho de mídia,
 * texto renderizado) montada uma vez por ciclo; por destinatário só entram as variáveis do cliente,
 * do contato e do responsável. O link do cabeçalho é assinado a cada ciclo (vale durante o envio).
 */

const MEDIA_TYPE: Record<string, "image" | "video" | "document"> = { IMAGE: "image", VIDEO: "video", DOCUMENT: "document" }
const HEADER_LINK_SECONDS = 6 * 60 * 60

export interface CampaignMessageBase {
    value: CampaignTemplateValue
    template: WhatsAppTemplateDto
    common: TemplateParameters
    headerMedia?: { type: "image" | "video" | "document"; link: string; fileName?: string }
    /** Corpo com as variáveis comuns trocadas (as do destinatário ficam para `renderFor`). */
    texto: string
}

export async function buildCampaignBase(campaign: ICampaign, template: WhatsAppTemplateDto): Promise<CampaignMessageBase> {
    const value = campaign.template as CampaignTemplateValue
    const fixed = await loadFixedData(String(campaign.companyId), campaign)
    const header = template.header && template.header.format !== "TEXT" ? template.header.format : null
    const media = value.midiaCabecalho
    const headerMedia =
        header && media && MEDIA_TYPE[header]
            ? { type: MEDIA_TYPE[header]!, link: await getFileUrl(media.storageKey, { audience: "server", expiresIn: HEADER_LINK_SECONDS }), ...(header === "DOCUMENT" ? { fileName: media.fileName } : {}) }
            : undefined
    return { value, template, common: commonParameters(template, value, fixed), ...(headerMedia ? { headerMedia } : {}), texto: renderCommon(template.body.text, "body", value, fixed) }
}

export function instructionFor(base: CampaignMessageBase, recipient: RecipientData): OutboundInstruction {
    const own = recipientParameters(base.template, base.value, recipient)
    const parameters = { ...base.common.parameters, ...own.parameters }
    const headerParameters = { ...base.common.headerParameters, ...own.headerParameters }
    const buttonParameters = [...base.common.buttonParameters, ...own.buttonParameters].sort((a, b) => a.index - b.index)
    return {
        type: "template",
        templateName: base.value.nome,
        language: base.value.idioma,
        parameters,
        ...(Object.keys(headerParameters).length ? { headerParameters } : {}),
        ...(base.headerMedia ? { headerMedia: base.headerMedia } : {}),
        ...(buttonParameters.length ? { buttonParameters } : {}),
    }
}

/** Texto da mensagem na conversa do contato (todas as variáveis trocadas). */
export const renderFor = (base: CampaignMessageBase, recipient: RecipientData) => renderWithSources(base.texto, "body", base.value, null, recipient)
