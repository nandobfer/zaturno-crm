"use client"

import { useCallback, useId } from "react"
import { AnimatePresence, motion } from "framer-motion"
import { Bot } from "lucide-react"
import { toast } from "sonner"
import { Button } from "@/components/zaturno/button"
import { fadeUp } from "@/components/motion/presets"
import { cn } from "@/lib/utils"
import { useCompanySlug } from "@/features/companies/hooks/useCompanySlug"
import { usePermissions } from "@/features/users/hooks/usePermissions"
import { AgentMemoryCountLabel } from "@/features/engramind/components/AgentMemoryCountLabel"
import type { MemoryDto } from "@/features/ai/types"
import { useClientContactMemories, useClientContactMemoriesRealtime, useClientContactMemoryMutation } from "../../hooks/useClientContactMemories"
import { AgentMemoryArchivedList } from "./AgentMemoryArchivedList"
import { AgentMemoryListItem } from "./AgentMemoryListItem"
import { AGENT_MEMORIES_DESCRIPTION, AGENT_MEMORIES_TITLE } from "./agent-memories-copy"

/**
 * "Memórias do agente" na ficha do lead/cliente (ZC-74): lista das memórias do Agente Vendedor em todos os contatos do
 * cliente — título e prévia, clique abre o texto completo. Some enquanto carrega e sem memórias ativas. Só o agente
 * cria; com `conversations.contact_memories`, a equipe arquiva (com "Desfazer") e restaura as arquivadas recentes.
 */
export function ClientAgentMemories({ clientId, className }: { clientId: string; className?: string }) {
    const slug = useCompanySlug()
    if (!slug || !clientId) return null
    return <ClientAgentMemoriesBody clientId={clientId} className={className} />
}

function ClientAgentMemoriesBody({ clientId, className }: { clientId: string; className?: string }) {
    const titleId = useId()
    const { can } = usePermissions()
    const canEdit = can("conversations.contact_memories")
    const active = useClientContactMemories(clientId, "ativas")
    const archived = useClientContactMemories(clientId, "arquivadas")
    const mutation = useClientContactMemoryMutation(clientId)
    useClientContactMemoriesRealtime(clientId)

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
                        <ul className="space-y-2">
                            <AnimatePresence initial={false}>
                                {ativas.map((memory) => (
                                    <AgentMemoryListItem key={memory.id} memory={memory} onArchive={canEdit ? archive : undefined} />
                                ))}
                            </AnimatePresence>
                        </ul>
                    )}
                    <AgentMemoryArchivedList memories={archived.data ?? []} onRestore={canEdit ? restore : undefined} />
                </motion.section>
            )}
        </AnimatePresence>
    )
}
