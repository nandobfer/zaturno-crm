"use client"

import type { ReactNode } from "react"
import { useSortable } from "@dnd-kit/sortable"
import { CSS } from "@dnd-kit/utilities"
import { motion } from "framer-motion"
import { GripVertical, Trash2 } from "lucide-react"
import { IconAction } from "@/components/crm/icon-action"
import { listItem } from "@/components/motion/presets"
import { cn } from "@/lib/utils"

/** Item arrastável pela alça (dnd-kit) com entrada/saída animada e o botão de remover. */
export function SortableItem({ id, label, onRemove, children }: { id: string; label: string; onRemove: () => void; children: ReactNode }) {
    const { attributes, listeners, setNodeRef, transform, transition, isDragging } = useSortable({ id })
    return (
        <motion.li variants={listItem} initial="hidden" animate="visible" exit="exit" className="list-none">
            <div ref={setNodeRef} style={{ transform: CSS.Transform.toString(transform), transition }} className={cn("flex items-start gap-2 rounded-md border bg-card p-3", isDragging && "relative z-10 shadow-lg ring-2 ring-primary/40")}>
                <button type="button" className="mt-2 cursor-grab rounded p-1 text-muted-foreground hover:text-foreground active:cursor-grabbing" aria-label={`Mover ${label}`} {...attributes} {...listeners}>
                    <GripVertical className="h-4 w-4" aria-hidden />
                </button>
                <div className="min-w-0 flex-1">{children}</div>
                <IconAction icon={Trash2} label={`Remover ${label}`} tone="danger" onClick={onRemove} />
            </div>
        </motion.li>
    )
}
