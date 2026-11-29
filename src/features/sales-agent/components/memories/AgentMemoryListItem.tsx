"use client"

import { memo, useId, useState } from "react"
import { AnimatePresence, motion, useReducedMotion } from "framer-motion"
import { Archive, ChevronDown } from "lucide-react"
import { Button } from "@/components/zaturno/button"
import { Tooltip } from "@/components/zaturno/tooltip"
import { DURATION, listItem } from "@/components/motion/presets"
import type { MemoryDto } from "@/features/ai/types"

interface AgentMemoryListItemProps {
    memory: MemoryDto
    /** Mostra "Arquivar memória" (com `conversations.contact_memories`). */
    onArchive?: (memory: MemoryDto) => void
    /** Na lista virtualizada (mais de 50), a posição vem do virtualizador: sem animação de layout. */
    virtualized?: boolean
}

/**
 * Item da lista "Memórias do agente" da ficha (ZC-74): título, contato (cliente com mais de um) e a prévia do texto
 * em duas linhas. O botão do item abre e fecha o texto completo; arquivar fica fora dele.
 */
export const AgentMemoryListItem = memo(function AgentMemoryListItem({ memory, onArchive, virtualized = false }: AgentMemoryListItemProps) {
    const [open, setOpen] = useState(false)
    const reduced = useReducedMotion()
    const regionId = useId()
    return (
        <motion.div role="listitem" layout={virtualized ? false : "position"} variants={listItem} initial="hidden" animate="visible" exit="exit" className="flex items-start gap-2 rounded-lg border p-2.5 text-sm" data-testid="agent-memory-item">
            <div className="min-w-0 flex-1">
                <button type="button" aria-expanded={open} aria-controls={regionId} onClick={() => setOpen((value) => !value)} className="flex w-full min-w-0 flex-col items-stretch gap-0.5 rounded-sm text-left focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary">
                    <span className="flex min-w-0 items-center gap-2">
                        <span className="min-w-0 flex-1 truncate font-medium">{memory.resumo}</span>
                        {memory.contato && <span className="max-w-[40%] shrink-0 truncate text-xs text-muted-foreground">{memory.contato}</span>}
                        <motion.span animate={{ rotate: open ? 180 : 0 }} transition={{ duration: reduced ? 0 : DURATION.fast }} className="shrink-0 text-muted-foreground" aria-hidden>
                            <ChevronDown className="h-3.5 w-3.5" />
                        </motion.span>
                    </span>
                    {!open && <span className="line-clamp-2 break-words text-xs text-muted-foreground" data-testid="agent-memory-preview">{memory.texto}</span>}
                </button>
                <AnimatePresence initial={false}>
                    {open && (
                        <motion.div
                            key="texto"
                            id={regionId}
                            initial={reduced ? { opacity: 0 } : { height: 0, opacity: 0 }}
                            animate={reduced ? { opacity: 1 } : { height: "auto", opacity: 1 }}
                            exit={reduced ? { opacity: 0 } : { height: 0, opacity: 0 }}
                            transition={{ duration: DURATION.base }}
                            className="overflow-hidden"
                        >
                            <p className="whitespace-pre-line break-words pt-1 text-xs text-foreground" data-testid="agent-memory-full">
                                {memory.texto}
                            </p>
                        </motion.div>
                    )}
                </AnimatePresence>
            </div>
            {onArchive && (
                // "archive" não está no registro de ícones do DS: botão do DS com o ícone do lucide.
                <Tooltip content="Arquivar memória">
                    <Button size="sm" appearance="subtle" className="h-7 w-7 shrink-0 px-0" aria-label="Arquivar memória" onClick={() => onArchive(memory)}>
                        <Archive className="h-3.5 w-3.5" aria-hidden />
                    </Button>
                </Tooltip>
            )}
        </motion.div>
    )
})
