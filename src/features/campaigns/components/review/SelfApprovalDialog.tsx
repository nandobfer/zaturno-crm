"use client"

import { useState } from "react"
import { AnimatePresence, motion, useReducedMotion } from "framer-motion"
import { ShieldAlert } from "lucide-react"
import { Button } from "@/components/zaturno/button"
import { Modal, footerClasses } from "@/components/zaturno/modal"
import { cn } from "@/lib/zaturno/utils"
import { selfApprovalSchema } from "../../schemas"
import { CampaignNoteForm } from "./CampaignNoteForm"

interface SelfApprovalDialogProps {
    open: boolean
    onOpenChange: (open: boolean) => void
    pending: boolean
    onConfirm: (justificativa: string) => void
    /** Textos da alteração de campanha em andamento (#293); sem eles, os da aprovação da campanha. */
    question?: string
    confirmLabel?: string
}

/**
 * Autoaprovação (quem criou a campanha aprova): primeiro a confirmação; depois, a justificativa
 * obrigatória (mesmo schema da API), que fica no histórico e no card da campanha.
 */
export function SelfApprovalDialog({ open, onOpenChange, pending, onConfirm, question = "Você que criou essa campanha, tem certeza que deseja aprovar?", confirmLabel = "Aprovar e agendar" }: SelfApprovalDialogProps) {
    const reduceMotion = useReducedMotion()
    const [confirmed, setConfirmed] = useState(false)
    const change = (value: boolean) => {
        if (!value) setConfirmed(false)
        onOpenChange(value)
    }
    const swap = { initial: reduceMotion ? false : { opacity: 0, x: 12 }, animate: { opacity: 1, x: 0 }, exit: reduceMotion ? undefined : { opacity: 0, x: -12 }, transition: { duration: 0.18 } } as const

    return (
        <Modal open={open} onOpenChange={change} icon={ShieldAlert} title="Autoaprovação" description={question}>
                <AnimatePresence mode="wait" initial={false}>
                    {!confirmed ? (
                        <motion.div key="ask" {...swap}>
                            <div className={cn(footerClasses, "-mx-300")}>
                                <Button onClick={() => change(false)}>Cancelar</Button>
                                <Button appearance="primary" onClick={() => setConfirmed(true)}>
                                    Sim, quero aprovar
                                </Button>
                            </div>
                        </motion.div>
                    ) : (
                        <motion.div key="justify" {...swap} className="space-y-4">
                            <CampaignNoteForm
                                field="justificativa"
                                label="Justificativa"
                                schema={selfApprovalSchema}
                                pending={pending}
                                confirmLabel={confirmLabel}
                                placeholder="Por que você mesmo está aprovando esta campanha?"
                                onCancel={() => change(false)}
                                onConfirm={onConfirm}
                            />
                        </motion.div>
                    )}
                </AnimatePresence>
        </Modal>
    )
}
