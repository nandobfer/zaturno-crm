"use client"

import { useCallback, useId } from "react"
import { AnimatePresence, motion } from "framer-motion"
import { Bot } from "lucide-react"
import { toast } from "sonner"
import { Button } from "@/components/zaturno/button"
import { fadeUp } from "@/components/motion/presets"
import { cn } from "@/lib/utils"
import { usePermissions } from "@/features/users/hooks/usePermissions"
import { AgentMemoryCountLabel } from "@/features/engramind/components/AgentMemoryCountLabel"
import type { MemoryDto } from "@/features/ai/types"
import { useContactMemories, useContactMemoriesRealtime, useContactMemoryMutation, type ContactMemorySource } from "../../hooks/useClientContactMemories"
import { AgentMemoryArchivedList } from "./AgentMemoryArchivedList"
import { AgentMemoryActiveList } from "./AgentMemoryActiveList"
import { AGENT_MEMORIES_DESCRIPTION, AGENT_MEMORIES_TITLE } from "./agent-memories-copy"

/**
 * Bloco "Memórias do agente" em lista (ZC-74), comum às fichas e ao painel do Atendimento: título e prévia, clique abre
 * o texto completo. Some enquanto carrega e sem memórias ativas. Só o agente cria; com `conversations.contact_memories`,
 * a equipe arquiva (com "Desfazer") e restaura as arquivadas recentes.
 */
export function AgentContactMemories({ source, className }: { source: ContactMemorySource; className?: string }) {
    const titleId = useId()
    const { can } = usePermissions()
    const canEdit = can("conversations.contact_memories")
    const active = useContactMemories(source, "ativas")
    const archived = useContactMemories(source, "arquivadas")
    const mutation = useContactMemoryMutation(source)
    useContactMemoriesRealtime(source)

    const { mutate } = mutation
    const restore = useCallback((memory: MemoryDto) => mutate({ type: "restore", memoryId: memory.id }), [mutate])
    const archive = useCallback(
        (memory: MemoryDto) =>
            mutate(
                { type: "archive", memoryId: memory.id },
                { onSuccess: () => toast.success("Memória arquivada", { action: { label: "Desfazer", onClick: () => mutate({ type: "restore", memoryId: memory.id }) } }) },
            ),
        [mutate],
    )

    const ativas = active.data ?? []
    const visible = active.isError || (active.isSuccess && ativas.length > 0)
    return (
        <AnimatePresence initial={false}>
            {visible && (
                <motion.section key="agent-memories" aria-labelledby={titleId} variants={fadeUp} initial="hidden" animate="visible" exit="exit" className={cn("space-y-2", className)} data-section="agent-memories" data-testid="agent-memory-list">
                    <h3 id={titleId} className="flex items-center gap-2 text-sm font-semibold">
                        <Bot className="h-4 w-4 text-primary" aria-hidden /> {AGENT_MEMORIES_TITLE}
                        {ativas.length > 0 && <AgentMemoryCountLabel count={ativas.length} />}
                    </h3>
                    <p className="text-xs text-muted-foreground">{AGENT_MEMORIES_DESCRIPTION}</p>
                    {active.isError ? (
                        <div className="flex items-center justify-between gap-2 rounded-lg border p-2.5 text-xs text-muted-foreground" role="alert">
                            <span>Não foi possível carregar as memórias do agente.</span>
                            <Button size="sm" appearance="subtle" onClick={() => void active.refetch()}>
                                Tentar novamente
                            </Button>
                        </div>
                    ) : (
                        <AgentMemoryActiveList memories={ativas} onArchive={canEdit ? archive : undefined} />
                    )}
                    <AgentMemoryArchivedList memories={archived.data ?? []} onRestore={canEdit ? restore : undefined} />
                </motion.section>
            )}
        </AnimatePresence>
    )
}
