"use client"

import { Button } from "@/components/zaturno/button"
import type { MemoryDto } from "@/features/ai/types"

/** "Arquivadas recentemente" das Memórias do agente da ficha, no mesmo formato das Memórias do vendedor. */
export function AgentMemoryArchivedList({ memories, onRestore }: { memories: MemoryDto[]; onRestore?: (memory: MemoryDto) => void }) {
    if (memories.length === 0) return null
    return (
        <details className="text-xs text-muted-foreground" data-testid="agent-memory-archived">
            <summary className="cursor-pointer select-none">Arquivadas recentemente ({memories.length})</summary>
            <ul className="mt-2 space-y-1.5">
                {memories.map((memory) => (
                    <li key={memory.id} className="flex items-center gap-2 rounded-md bg-muted/40 px-2 py-1.5">
                        <span className="min-w-0 flex-1 break-words line-through">{memory.resumo}</span>
                        {onRestore && (
                            <Button size="sm" appearance="subtle" iconBefore="rotate-ccw" className="h-7 px-2" onClick={() => onRestore(memory)}>
                                Restaurar
                            </Button>
                        )}
                    </li>
                ))}
            </ul>
        </details>
    )
}
