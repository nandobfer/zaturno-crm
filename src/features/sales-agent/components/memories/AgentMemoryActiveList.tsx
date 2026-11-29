"use client"

import { useRef } from "react"
import { AnimatePresence } from "framer-motion"
import { VIRTUALIZE_AFTER, VirtualStack } from "@/components/crm/virtual-stack"
import type { MemoryDto } from "@/features/ai/types"
import { AgentMemoryListItem } from "./AgentMemoryListItem"

/** Altura estimada de um item fechado (título + prévia em duas linhas); o virtualizador mede a real. */
const ITEM_ESTIMATE = 76

/**
 * Ativas das Memórias do agente da ficha: até 50 itens, a lista inteira com entrada/saída animadas; acima disso
 * (vários contatos com até 20 cada), virtualizada com TanStack Virtual numa área que rola.
 */
export function AgentMemoryActiveList({ memories, onArchive }: { memories: MemoryDto[]; onArchive?: (memory: MemoryDto) => void }) {
    const scrollRef = useRef<HTMLDivElement>(null)
    if (memories.length <= VIRTUALIZE_AFTER) {
        return (
            <div role="list" className="space-y-2">
                <AnimatePresence initial={false}>
                    {memories.map((memory) => (
                        <AgentMemoryListItem key={memory.id} memory={memory} onArchive={onArchive} />
                    ))}
                </AnimatePresence>
            </div>
        )
    }
    return (
        <div ref={scrollRef} role="list" className="max-h-[28rem] overflow-y-auto pr-1" data-testid="agent-memory-virtual">
            <VirtualStack
                count={memories.length}
                scrollRef={scrollRef}
                getKey={(index) => memories[index]!.id}
                estimateSize={ITEM_ESTIMATE}
                renderItem={(index) => (
                    <div className="pb-2">
                        <AgentMemoryListItem memory={memories[index]!} onArchive={onArchive} virtualized />
                    </div>
                )}
                className="w-full"
            />
        </div>
    )
}
