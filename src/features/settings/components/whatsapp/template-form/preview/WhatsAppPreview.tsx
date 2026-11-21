"use client"

import { AnimatePresence, motion } from "framer-motion"
import { Copy, ExternalLink, FileText, ImageIcon, List, Phone, Play, Reply } from "lucide-react"
import type { TemplateButtonType, TemplateFormInput } from "../../../../schemas/whatsapp-template.schema"
import { WhatsAppFormattedText } from "./WhatsAppFormattedText"

const BUTTON_ICON: Record<TemplateButtonType, typeof Reply> = { QUICK_REPLY: Reply, URL: ExternalLink, PHONE_NUMBER: Phone, COPY_CODE: Copy }

interface WhatsAppPreviewProps {
    values: TemplateFormInput
    /** Nome exibido no topo (nome verificado ou rótulo do número). */
    businessName: string
    showExamples: boolean
}

function MediaHeader({ values }: { values: TemplateFormInput }) {
    const url = values.headerMedia?.previewUrl ?? null
    if (values.headerType === "IMAGE") {
        return url ? (
            // eslint-disable-next-line @next/next/no-img-element -- URL assinada/externa, sem otimização do Next
            <img src={url} alt="Imagem do cabeçalho" className="mb-1.5 max-h-48 w-full rounded-md object-cover" />
        ) : (
            <div className="mb-1.5 flex h-32 items-center justify-center rounded-md bg-black/5 text-wa-icon">
                <ImageIcon className="h-8 w-8" aria-hidden />
            </div>
        )
    }
    if (values.headerType === "VIDEO") {
        return (
            <div className="relative mb-1.5 flex h-36 items-center justify-center overflow-hidden rounded-md bg-black/80">
                {url && <video src={url} muted playsInline preload="metadata" className="absolute inset-0 h-full w-full object-cover" />}
                <span className="relative flex h-10 w-10 items-center justify-center rounded-full bg-black/50 text-white">
                    <Play className="h-5 w-5" aria-hidden />
                </span>
            </div>
        )
    }
    return (
        <div className="mb-1.5 flex items-center gap-2 rounded-md bg-black/5 px-2.5 py-2">
            <FileText className="h-7 w-7 shrink-0 text-red-500" aria-hidden />
            <div className="min-w-0">
                <p className="truncate text-[13px]">{values.headerMedia?.fileName || "documento.pdf"}</p>
                <p className="text-[11px] text-wa-muted">PDF</p>
            </div>
        </div>
    )
}

function PreviewButton({ type, label }: { type: TemplateButtonType | "LIST"; label: string }) {
    const Icon = type === "LIST" ? List : BUTTON_ICON[type]
    return (
        <div className="flex items-center justify-center gap-1.5 border-t border-wa-border py-2 text-[13px] font-medium text-wa-link">
            <Icon className="h-3.5 w-3.5" aria-hidden />
            <span className="truncate">{label}</span>
        </div>
    )
}

/**
 * Simulação de como o cliente recebe o template no WhatsApp: balão recebido com cabeçalho, corpo
 * formatado, rodapé e botões (com mais de 3, o WhatsApp mostra 2 e "Ver todas as opções").
 */
export function WhatsAppPreview({ values, businessName, showExamples }: WhatsAppPreviewProps) {
    const body = values.body ?? ""
    const buttons = (values.buttons ?? []).map((button) => ({
        type: button.type,
        label: button.type === "COPY_CODE" ? button.text?.trim() || "Copiar código" : button.text?.trim() || "Botão",
    }))
    const visible = buttons.length > 3 ? buttons.slice(0, 2) : buttons
    const initials = businessName.trim().slice(0, 2).toUpperCase() || "WA"

    return (
        <div className="overflow-hidden rounded-2xl border bg-wa-panel shadow-sm" aria-label="Prévia no WhatsApp">
            <div className="flex items-center gap-2.5 bg-wa-header px-3 py-2.5 text-white">
                <span className="flex h-8 w-8 items-center justify-center rounded-full bg-white/20 text-xs font-semibold">{initials}</span>
                <div className="min-w-0">
                    <p className="truncate text-sm font-medium">{businessName}</p>
                    <p className="text-[11px] text-white/80">Conta comercial</p>
                </div>
            </div>
            <div className="wa-chat-bg flex min-h-[420px] flex-col gap-2 p-3">
                <span className="mx-auto rounded-md bg-white/90 px-2 py-0.5 text-[11px] uppercase text-wa-muted shadow-sm">Hoje</span>
                <div className="w-full max-w-[88%] overflow-hidden rounded-lg rounded-tl-none bg-wa-in text-wa-text shadow-sm" data-testid="template-preview-bubble">
                    <div className="space-y-1 px-2.5 pb-1.5 pt-2 text-[13.5px] leading-snug">
                        {values.headerType === "TEXT" && values.headerText?.trim() && (
                            <p className="text-[15px] font-bold">
                                <WhatsAppFormattedText text={values.headerText} examples={[values.headerExample]} showExamples={showExamples} />
                            </p>
                        )}
                        {(values.headerType === "IMAGE" || values.headerType === "VIDEO" || values.headerType === "DOCUMENT") && <MediaHeader values={values} />}
                        <div className="space-y-1 break-words" data-testid="template-preview-body">
                            {body.trim() ? (
                                <WhatsAppFormattedText text={body} examples={values.bodyExamples ?? []} showExamples={showExamples} />
                            ) : (
                                <p className="text-wa-muted">O texto da mensagem aparece aqui.</p>
                            )}
                        </div>
                        {values.footer?.trim() && <p className="pt-0.5 text-[12px] text-wa-muted">{values.footer}</p>}
                        <p className="text-right text-[10.5px] text-wa-muted">10:24</p>
                    </div>
                    <AnimatePresence initial={false}>
                        {visible.map((button, index) => (
                            <motion.div key={`${button.type}-${index}`} initial={{ opacity: 0, height: 0 }} animate={{ opacity: 1, height: "auto" }} exit={{ opacity: 0, height: 0 }} transition={{ duration: 0.15 }}>
                                <PreviewButton type={button.type} label={button.label} />
                            </motion.div>
                        ))}
                        {buttons.length > 3 && (
                            <motion.div key="all" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }}>
                                <PreviewButton type="LIST" label="Ver todas as opções" />
                            </motion.div>
                        )}
                    </AnimatePresence>
                </div>
            </div>
        </div>
    )
}
