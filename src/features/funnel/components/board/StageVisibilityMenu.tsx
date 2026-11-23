"use client"

import { motion } from "framer-motion"
import { ListFilter, RotateCcw } from "lucide-react"
import { listContainer, listItem } from "@/components/motion/presets"
import { Button } from "@/components/ui/button"
import { Checkbox } from "@/components/ui/checkbox"
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover"
import type { FunnelColumnDto } from "../../board"

interface StageVisibilityMenuProps {
    stages: readonly FunnelColumnDto[]
    hidden: readonly string[]
    onChange: (hidden: string[]) => void
}

/**
 * "Etapas" do kanban (ZC-29): mostra ou oculta colunas NESTE navegador, por empresa. Oculta não é
 * excluída — os leads continuam na coluna, e a automação e os relatórios não mudam. Uma coluna
 * criada depois entra visível (a preferência guarda o que está oculto).
 */
export function StageVisibilityMenu({ stages, hidden, onChange }: StageVisibilityMenuProps) {
    const toggle = (key: string) => onChange(hidden.includes(key) ? hidden.filter((item) => item !== key) : [...hidden, key])
    return (
        <Popover>
            <PopoverTrigger asChild>
                <Button variant="outline" className="h-9 px-4">
                    <ListFilter aria-hidden /> Etapas
                </Button>
            </PopoverTrigger>
            <PopoverContent align="end" className="w-64 p-2">
                <motion.div variants={listContainer} initial="hidden" animate="visible" className="max-h-[60vh] overflow-y-auto" role="group" aria-label="Etapas visíveis no kanban">
                    {stages.map((stage) => {
                        const visible = !hidden.includes(stage.key)
                        return (
                            <motion.label key={stage.key} variants={listItem} htmlFor={`etapa-${stage.key}`} className="flex cursor-pointer items-center gap-2 rounded px-2 py-1.5 text-sm hover:bg-muted">
                                <Checkbox id={`etapa-${stage.key}`} checked={visible} onCheckedChange={() => toggle(stage.key)} />
                                <span className="h-2 w-2 shrink-0 rounded-full" style={{ backgroundColor: stage.cor }} aria-hidden />
                                <span className="min-w-0 flex-1 truncate">{stage.nome}</span>
                            </motion.label>
                        )
                    })}
                </motion.div>
                {hidden.length > 0 && (
                    <Button variant="ghost" size="sm" className="mt-1 w-full justify-start text-xs" onClick={() => onChange([])}>
                        <RotateCcw className="h-3.5 w-3.5" aria-hidden /> Mostrar todas
                    </Button>
                )}
            </PopoverContent>
        </Popover>
    )
}
