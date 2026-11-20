"use client"

import { WhatsAppPreview } from "@/features/settings/components/whatsapp/template-form/preview/WhatsAppPreview"
import type { TemplateFormInput } from "@/features/settings/schemas/whatsapp-template.schema"
import type { WhatsAppTemplateDto } from "@/features/settings/types"
import type { HeaderMedia } from "./HeaderMediaField"

interface TemplateMappingPreviewProps {
    template: WhatsAppTemplateDto
    /** Texto do cabeçalho/corpo com as variáveis já trocadas por quem usa. */
    render: (text: string, kind: "header" | "body") => string
    headerMedia: HeaderMedia | null
    /** URL local do arquivo recém-enviado (prévia de imagem/vídeo). */
    mediaPreviewUrl: string | null
    businessName: string
}

/** Prévia no WhatsApp do template mapeado (campanha e Nova conversa). */
export function TemplateMappingPreview({ template, render, headerMedia, mediaPreviewUrl, businessName }: TemplateMappingPreviewProps) {
    const header = template.header
    const values: TemplateFormInput = {
        name: template.name,
        category: template.category === "UTILITY" ? "UTILITY" : "MARKETING",
        headerType: header ? header.format : "NONE",
        headerText: header?.format === "TEXT" ? render(header.text, "header") : "",
        headerExample: "",
        headerMedia: header && header.format !== "TEXT" ? { mediaHandle: "", fileName: headerMedia?.fileName ?? "", mimeType: headerMedia?.mimeType ?? "", previewUrl: mediaPreviewUrl } : null,
        body: render(template.body.text, "body"),
        bodyExamples: [],
        footer: template.footer ?? "",
        buttons: template.buttons.map((button) => ({ type: button.type, text: "text" in button ? button.text : "" })),
    }
    return <WhatsAppPreview values={values} businessName={businessName} showExamples={false} />
}
