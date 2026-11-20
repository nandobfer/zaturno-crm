"use client"

import { Copy, ExternalLink, FileText, ImageIcon, Phone, Play, Reply } from "lucide-react"
import { WhatsAppFormattedText } from "@/features/settings/components/whatsapp/template-form/preview/WhatsAppFormattedText"
import type { SendableTemplateDto } from "../../types"
import { renderVariables, type TemplateValues } from "../../utils/template-fill"

const BUTTON_ICON = { QUICK_REPLY: Reply, URL: ExternalLink, PHONE_NUMBER: Phone, COPY_CODE: Copy } as const

interface TemplateMessagePreviewProps {
    template: SendableTemplateDto
    values: TemplateValues
    /** Miniatura do arquivo escolhido para o cabeçalho (senão, o exemplo do template). */
    headerPreviewUrl?: string | null
    headerFileName?: string | null
}

/** Como o cliente recebe o template: cabeçalho, corpo formatado, rodapé e botões. */
export function TemplateMessagePreview({ template, values, headerPreviewUrl, headerFileName }: TemplateMessagePreviewProps) {
    const header = template.header
    const mediaUrl = headerPreviewUrl ?? (header && header.format !== "TEXT" ? header.exampleUrl : null)
    return (
        <div className="wa-chat-bg rounded-lg p-3" aria-label="Prévia do template" data-testid="template-send-preview">
            <div className="max-w-[88%] overflow-hidden rounded-lg rounded-tl-none bg-wa-in text-[13.5px] leading-snug text-wa-text shadow-sm">
                <div className="space-y-1 px-2.5 pb-1.5 pt-2">
                    {header?.format === "TEXT" && <p className="text-[15px] font-bold">{renderVariables(header.text, values.parametrosCabecalho ?? {})}</p>}
                    {header?.format === "IMAGE" &&
                        (mediaUrl ? (
                            // eslint-disable-next-line @next/next/no-img-element -- blob local ou exemplo da Meta
                            <img src={mediaUrl} alt="Imagem do cabeçalho" className="max-h-44 w-full rounded-md object-cover" />
                        ) : (
                            <div className="flex h-28 items-center justify-center rounded-md bg-black/5 text-wa-icon">
                                <ImageIcon className="h-8 w-8" aria-hidden />
                            </div>
                        ))}
                    {header?.format === "VIDEO" && (
                        <div className="relative flex h-32 items-center justify-center overflow-hidden rounded-md bg-black/80">
                            {mediaUrl && <video src={mediaUrl} muted playsInline preload="metadata" className="absolute inset-0 h-full w-full object-cover" />}
                            <Play className="relative h-8 w-8 text-white" aria-hidden />
                        </div>
                    )}
                    {header?.format === "DOCUMENT" && (
                        <div className="flex items-center gap-2 rounded-md bg-black/5 px-2.5 py-2">
                            <FileText className="h-7 w-7 shrink-0 text-red-500" aria-hidden />
                            <span className="truncate text-[13px]">{headerFileName ?? "Documento"}</span>
                        </div>
                    )}
                    <div className="space-y-1 break-words">
                        <WhatsAppFormattedText text={renderVariables(template.body, values.parametros)} />
                    </div>
                    {template.footer && <p className="text-[12px] text-wa-muted">{template.footer}</p>}
                </div>
                {template.buttons.map((button, index) => {
                    const Icon = BUTTON_ICON[button.type]
                    return (
                        <div key={`${button.type}-${index}`} className="flex items-center justify-center gap-1.5 border-t border-wa-border py-2 text-[13px] font-medium text-wa-link">
                            <Icon className="h-3.5 w-3.5" aria-hidden /> {button.text}
                        </div>
                    )
                })}
            </div>
        </div>
    )
}
