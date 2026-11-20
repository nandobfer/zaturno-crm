"use client"

import { useState } from "react"
import { AnimatePresence, motion } from "framer-motion"
import { ListChecks } from "lucide-react"
import { tabSwap } from "@/components/motion/presets"
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog"
import { OptionTabs } from "@/components/crm/option-tabs"
import type { SendMessageInput } from "../../schemas"
import { ButtonsForm } from "./interactive/ButtonsForm"
import { ListForm } from "./interactive/ListForm"
import { CtaUrlForm, LocationRequestForm } from "./interactive/SimpleInteractiveForms"

type Kind = "botoes" | "lista" | "link" | "localizacao"

const OPTIONS = [
    { value: "botoes", label: "Botões" },
    { value: "lista", label: "Lista" },
    { value: "link", label: "Link" },
    { value: "localizacao", label: "Pedir localização" },
] as const

interface InteractiveMessageDialogProps {
    open: boolean
    onOpenChange: (open: boolean) => void
    onSend: (input: SendMessageInput) => void
}

/** Mensagens interativas do WhatsApp: botões, lista com seções, botão com link e pedido de localização. */
export function InteractiveMessageDialog({ open, onOpenChange, onSend }: InteractiveMessageDialogProps) {
    const [kind, setKind] = useState<Kind>("botoes")
    const send = (input: SendMessageInput) => {
        onSend(input)
        onOpenChange(false)
    }
    return (
        <Dialog open={open} onOpenChange={onOpenChange}>
            <DialogContent className="max-h-[92vh] max-w-2xl overflow-y-auto">
                <DialogHeader>
                    <DialogTitle className="flex items-center gap-2">
                        <ListChecks className="h-5 w-5 text-amber-500" aria-hidden /> Mensagem interativa
                    </DialogTitle>
                    <DialogDescription>O cliente responde tocando nas opções. Só dentro da janela de 24 h.</DialogDescription>
                </DialogHeader>
                <OptionTabs options={OPTIONS} value={kind} onChange={setKind} aria-label="Tipo de mensagem interativa" className="w-full" />
                <AnimatePresence mode="wait" initial={false}>
                    <motion.div key={kind} variants={tabSwap} initial="hidden" animate="visible" exit="exit">
                        {kind === "botoes" && <ButtonsForm onSend={send} />}
                        {kind === "lista" && <ListForm onSend={send} />}
                        {kind === "link" && <CtaUrlForm onSend={send} />}
                        {kind === "localizacao" && <LocationRequestForm onSend={send} />}
                    </motion.div>
                </AnimatePresence>
            </DialogContent>
        </Dialog>
    )
}
