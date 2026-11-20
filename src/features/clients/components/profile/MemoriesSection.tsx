"use client"

import { useState } from "react"
import { AnimatePresence, motion } from "framer-motion"
import { Archive, Brain } from "lucide-react"
import { toast } from "sonner"
import { Button } from "@/components/zaturno/button"
import { TextArea } from "@/components/zaturno/textarea"
import { Tooltip } from "@/components/zaturno/tooltip"
import { listItem } from "@/components/motion/presets"
import { cn } from "@/lib/utils"
import { MAX_ACTIVE_MEMORIES, MEMORY_MAX } from "../../schemas"
import type { MemoryDto } from "../../types"
import { checkNewMemory, MEMORY_RULE_MESSAGES } from "../../utils/memories"
import { useMemoryMutation } from "../../hooks/useMemories"

interface MemoriesSectionProps {
    clientId: string
    memories: MemoryDto[]
    canEdit: boolean
}

/**
 * Memórias do vendedor (FR-030), escritas pela equipe: até 8 ativas; arquivar tem "Desfazer" no
 * toast. As memórias do Agente Vendedor ficam no bloco "Memórias do agente".
 */
export function MemoriesSection({ clientId, memories, canEdit }: MemoriesSectionProps) {
    const [texto, setTexto] = useState("")
    const mutation = useMemoryMutation(clientId)
    const ativas = memories.filter((memory) => memory.ativa)
    const arquivadas = memories.filter((memory) => !memory.ativa).slice(0, 5)
    const violation = texto.trim() ? checkNewMemory(texto, ativas.map((memory) => memory.texto)) : null

    const add = () => {
        if (violation || !texto.trim()) return
        mutation.mutate({ type: "add", texto })
        setTexto("")
    }

    const archive = (memory: MemoryDto) => {
        mutation.mutate(
            { type: "archive", memoryId: memory.id },
            {
                onSuccess: () =>
                    toast.success("Memória arquivada", {
                        action: { label: "Desfazer", onClick: () => mutation.mutate({ type: "restore", memoryId: memory.id }) },
                    }),
            },
        )
    }

    return (
        <section aria-labelledby="memorias-title" className="space-y-3">
            <h3 id="memorias-title" className="flex items-center gap-2 text-sm font-semibold">
                <Brain className="h-4 w-4 text-primary" aria-hidden /> Memórias do vendedor
                <span className="text-xs font-normal text-muted-foreground">
                    {ativas.length}/{MAX_ACTIVE_MEMORIES} ativas
                </span>
            </h3>
            {canEdit && (
                <div className="space-y-1.5">
                    <TextArea
                        label="Nova memória"
                        isLabelHidden
                        rows={2}
                        value={texto}
                        maxLength={MEMORY_MAX}
                        onChange={(event) => setTexto(event.target.value)}
                        placeholder="Ex.: prefere contato à tarde; compra a cada trimestre"
                    />
                    <div className="flex items-center justify-between gap-2">
                        <span className={cn("text-xs", violation ? "text-danger" : "text-muted-foreground")}>
                            {violation ? MEMORY_RULE_MESSAGES[violation] : `${texto.trim().length}/${MEMORY_MAX}`}
                        </span>
                        <Button size="sm" appearance="primary" onClick={add} disabled={!texto.trim() || Boolean(violation)}>
                            Adicionar memória
                        </Button>
                    </div>
                </div>
            )}
            <ul className="space-y-2">
                <AnimatePresence initial={false}>
                    {ativas.map((memory) => (
                        <motion.li key={memory.id} layout="position" variants={listItem} initial="hidden" animate="visible" exit="exit" className="flex items-start gap-2 rounded-lg border p-2.5 text-sm">
                            <span className="min-w-0 flex-1 break-words">{memory.texto}</span>
                            {canEdit && !memory.id.startsWith("temp-") && (
                                // "archive" não está no registro de ícones do DS: botão do DS com o ícone do lucide.
                                <Tooltip content="Arquivar memória">
                                    <Button size="sm" appearance="subtle" className="h-7 w-7 px-0" aria-label="Arquivar memória" onClick={() => archive(memory)}>
                                        <Archive className="h-3.5 w-3.5" aria-hidden />
                                    </Button>
                                </Tooltip>
                            )}
                        </motion.li>
                    ))}
                </AnimatePresence>
            </ul>
            {ativas.length === 0 && <p className="text-xs text-muted-foreground">Nenhuma memória ativa.</p>}
            {arquivadas.length > 0 && (
                <details className="text-xs text-muted-foreground">
                    <summary className="cursor-pointer select-none">Arquivadas recentemente ({arquivadas.length})</summary>
                    <ul className="mt-2 space-y-1.5">
                        {arquivadas.map((memory) => (
                            <li key={memory.id} className="flex items-center gap-2 rounded-md bg-muted/40 px-2 py-1.5">
                                <span className="min-w-0 flex-1 break-words line-through">{memory.texto}</span>
                                {canEdit && (
                                    <Button size="sm" appearance="subtle" iconBefore="rotate-ccw" className="h-7 px-2" onClick={() => mutation.mutate({ type: "restore", memoryId: memory.id })}>
                                        Restaurar
                                    </Button>
                                )}
                            </li>
                        ))}
                    </ul>
                </details>
            )}
        </section>
    )
}
