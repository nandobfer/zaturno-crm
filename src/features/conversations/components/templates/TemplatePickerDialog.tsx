"use client"

import { useState } from "react"
import { AnimatePresence, motion } from "framer-motion"
import { FileText } from "lucide-react"
import { tabSwap } from "@/components/motion/presets"
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog"
import { apiErrorCode, apiErrorMessage } from "@/lib/api"
import { WHATSAPP_NOT_CONFIGURED } from "@/features/whatsapp/constants"
import { useSendableTemplates, type TemplateDraft } from "../../hooks/useSendTemplate"
import type { SendableTemplateDto } from "../../types"
import { TemplateFillForm, type TemplateShortcut } from "./TemplateFillForm"
import { TemplateList } from "./TemplateList"

interface TemplatePickerDialogProps {
    open: boolean
    onOpenChange: (open: boolean) => void
    /** Conversa aberta: os templates são os da WABA do número dela (ZC-37). */
    conversationId: string
    shortcuts: TemplateShortcut[]
    submitting?: boolean
    onSubmit: (draft: TemplateDraft) => void
}

/** Enviar template aprovado: escolher (etapa 1) → preencher com prévia (etapa 2). */
export function TemplatePickerDialog({ open, onOpenChange, conversationId, shortcuts, submitting = false, onSubmit }: TemplatePickerDialogProps) {
    const templates = useSendableTemplates(open, conversationId)
    const [selected, setSelected] = useState<SendableTemplateDto | null>(null)
    const close = (next: boolean) => {
        if (!next) setSelected(null)
        onOpenChange(next)
    }
    return (
        <Dialog open={open} onOpenChange={close}>
            <DialogContent className="max-h-[92vh] max-w-2xl overflow-y-auto">
                <DialogHeader>
                    <DialogTitle className="flex items-center gap-2">
                        <FileText className="h-5 w-5 text-primary" aria-hidden /> {selected ? selected.name : "Enviar template"}
                    </DialogTitle>
                    <DialogDescription>Templates aprovados pela Meta para o número de WhatsApp da empresa. Podem ser enviados com a janela de 24 h fechada.</DialogDescription>
                </DialogHeader>
                <AnimatePresence mode="wait" initial={false}>
                    <motion.div key={selected?.templateId ?? "lista"} variants={tabSwap} initial="hidden" animate="visible" exit="exit">
                        {selected ? (
                            <TemplateFillForm
                                template={selected}
                                shortcuts={shortcuts}
                                submitting={submitting}
                                onBack={() => setSelected(null)}
                                onSubmit={(draft) => {
                                    onSubmit(draft)
                                    close(false)
                                }}
                            />
                        ) : (
                            <TemplateList
                                templates={templates.data?.templates}
                                isLoading={templates.isLoading}
                                error={templates.isError ? apiErrorMessage(templates.error, "Não foi possível carregar os templates.") : null}
                                notConfigured={templates.isError && apiErrorCode(templates.error) === WHATSAPP_NOT_CONFIGURED}
                                onRetry={() => void templates.refetch()}
                                onSelect={setSelected}
                            />
                        )}
                    </motion.div>
                </AnimatePresence>
            </DialogContent>
        </Dialog>
    )
}
