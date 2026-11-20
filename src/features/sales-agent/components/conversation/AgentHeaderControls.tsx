"use client"

import { AnimatePresence, motion } from "framer-motion"
import { Loader2, Undo2 } from "lucide-react"
import { Button } from "@/components/ui/button"
import { useConversationAgent, useReturnToAgent } from "../../hooks/useConversationAgent"
import { AgentBadge } from "./AgentBadge"

/**
 * Cabeçalho da conversa: selo do agente ("Agente atendendo" / "Passada pelo agente") e, para o
 * responsável (e para quem responde conversas de outra pessoa), "Devolver ao agente" (desabilitado
 * com o motivo quando não cabe).
 */
export function AgentHeaderControls({ conversationId, mine }: { conversationId: string; mine: boolean }) {
    const agent = useConversationAgent(conversationId)
    const giveBack = useReturnToAgent(conversationId)
    const data = agent.data
    if (!data) return null
    return (
        <AnimatePresence initial={false}>
            {data.status && (
                <motion.span key={data.status} initial={{ opacity: 0, scale: 0.95 }} animate={{ opacity: 1, scale: 1 }} exit={{ opacity: 0 }} title={data.motivo ?? undefined}>
                    <AgentBadge status={data.status} />
                </motion.span>
            )}
            {(mine || data.podeVerDevolver) && data.ligado && (
                <motion.span key="return" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} title={data.podeDevolver ? undefined : (data.devolverBloqueio ?? undefined)}>
                    <Button size="sm" variant="outline" className="hidden sm:inline-flex" disabled={!data.podeDevolver || giveBack.isPending} onClick={() => giveBack.mutate()}>
                        {giveBack.isPending ? <Loader2 className="animate-spin" aria-hidden /> : <Undo2 aria-hidden />} Devolver ao agente
                    </Button>
                </motion.span>
            )}
        </AnimatePresence>
    )
}
