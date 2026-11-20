"use client"

import { useState } from "react"
import { AnimatePresence, motion, useReducedMotion } from "framer-motion"
import { ChevronDown, ClipboardList } from "lucide-react"
import { formatPeriod } from "@/features/campaigns/utils/period-format"
import { useConversationCampaign } from "../hooks/useConversationCampaign"

/**
 * Regras da campanha de onde a conversa veio, num aviso recolhível acima das mensagens: o vendedor
 * consulta prazos, limites e condições sem sair do atendimento. Some sem campanha vigente ou sem regras.
 */
export function CampaignRulesBanner({ conversationId }: { conversationId: string }) {
    const reduceMotion = useReducedMotion()
    const [open, setOpen] = useState(false)
    const { data: campaign } = useConversationCampaign(conversationId)
    const period = formatPeriod(campaign?.periodo)

    return (
        <AnimatePresence initial={false}>
            {campaign && campaign.regras.trim() && (
                <motion.div
                    key={campaign.id}
                    initial={reduceMotion ? false : { opacity: 0, height: 0 }}
                    animate={{ opacity: 1, height: "auto" }}
                    exit={reduceMotion ? undefined : { opacity: 0, height: 0 }}
                    transition={{ duration: 0.2 }}
                    className="shrink-0 overflow-hidden border-b bg-primary/5"
                >
                    <button type="button" onClick={() => setOpen((value) => !value)} aria-expanded={open} className="flex w-full items-center gap-2 px-4 py-2 text-left text-xs">
                        <ClipboardList className="h-4 w-4 shrink-0 text-primary" aria-hidden />
                        <span className="min-w-0 flex-1 truncate">
                            <span className="font-semibold">Regras da campanha</span>
                            <span className="text-muted-foreground">
                                {" "}
                                · {campaign.codigo} · {campaign.nome}
                                {period && ` · ${period}`}
                            </span>
                        </span>
                        <motion.span animate={{ rotate: open ? 180 : 0 }} transition={{ duration: reduceMotion ? 0 : 0.2 }} className="text-muted-foreground">
                            <ChevronDown className="h-4 w-4" aria-hidden />
                        </motion.span>
                    </button>
                    <AnimatePresence initial={false}>
                        {open && (
                            <motion.p
                                key="rules"
                                initial={reduceMotion ? false : { opacity: 0, height: 0 }}
                                animate={{ opacity: 1, height: "auto" }}
                                exit={reduceMotion ? undefined : { opacity: 0, height: 0 }}
                                transition={{ duration: 0.2 }}
                                className="max-h-48 overflow-y-auto whitespace-pre-line px-4 pb-3 pl-10 text-sm leading-relaxed"
                            >
                                {campaign.regras}
                            </motion.p>
                        )}
                    </AnimatePresence>
                </motion.div>
            )}
        </AnimatePresence>
    )
}
