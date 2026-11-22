"use client"

import { useId } from "react"
import { AnimatePresence, motion } from "framer-motion"
import { Bot } from "lucide-react"
import { fadeUp } from "@/components/motion/presets"
import { cn } from "@/lib/utils"
import { MemoryList } from "@/features/ai/components/memories/MemoryList"
import { useMemories, type MemorySource } from "@/features/ai/hooks/useMemories"

interface AgentMemoriesSectionProps {
    source: MemorySource
    /** Com `conversations.contact_memories`: edita e exclui. Sem ela, só lê. */
    canEdit: boolean
    /** Na ficha, o bloco só aparece quando o contato tem memórias do agente. */
    hideWhenEmpty?: boolean
    className?: string
}

/**
 * "Memórias do agente": as memórias do contato registradas pelo Agente Vendedor (diferentes das
 * memórias do vendedor, escritas pela equipe). Só o agente cria; a equipe com permissão edita e
 * exclui. Usado no painel do Atendimento e nas fichas do lead e do cliente.
 */
export function AgentMemoriesSection({ source, canEdit, hideWhenEmpty = false, className }: AgentMemoriesSectionProps) {
    const titleId = useId()
    const { query, memories } = useMemories(source)
    const visible = !hideWhenEmpty || (query.isSuccess && memories.length > 0)
    return (
        <AnimatePresence initial={false}>
            {visible && (
                <motion.section key="agent-memories" aria-labelledby={titleId} variants={fadeUp} initial="hidden" animate="visible" exit="exit" className={cn("space-y-2", className)} data-section="agent-memories">
                    <h3 id={titleId} className="flex items-center gap-2 text-sm font-semibold">
                        <Bot className="h-4 w-4 text-primary" aria-hidden /> Memórias do agente
                        {memories.length > 0 && <span className="text-xs font-normal text-muted-foreground">{memories.length} {memories.length === 1 ? "ativa" : "ativas"}</span>}
                    </h3>
                    <p className="text-xs text-muted-foreground">O que o Agente Atendente registrou nos atendimentos para os próximos.</p>
                    <MemoryList
                        source={source}
                        canEdit={canEdit}
                        canCreate={false}
                        emptyTitle="Nenhuma memória do agente"
                        emptyDescription="O agente registra aqui o que for útil nos próximos atendimentos."
                    />
                </motion.section>
            )}
        </AnimatePresence>
    )
}
