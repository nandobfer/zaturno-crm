"use client"

import { useSortable } from "@dnd-kit/sortable"
import { CSS } from "@dnd-kit/utilities"
import { motion } from "framer-motion"
import { GripVertical, Pencil } from "lucide-react"
import { IconAction } from "@/components/crm/icon-action"
import { Switch } from "@/components/zaturno/switch"
import { listItem } from "@/components/motion/presets"
import { Lozenge } from "@/components/zaturno/lozenge"
import { cn } from "@/lib/zaturno/utils"
import { activeFilterKeys, filterText } from "@/features/campaigns/utils/segment-filters"
import type { SegmentInput } from "@/features/campaigns/schemas"
import type { AudiencePresetDto } from "../types"
import { AUDIENCE_PRESET_ICON } from "./preset-icons"

interface AudiencePresetRowProps {
    preset: AudiencePresetDto
    onEdit: () => void
    onToggle: (ativo: boolean) => void
}

/** Linha de um público pronto: arrasta pela alça (a ordem é a da campanha), ativa/desativa e edita. */
export function AudiencePresetRow({ preset, onEdit, onToggle }: AudiencePresetRowProps) {
    const pending = preset.id.startsWith("novo-")
    const { attributes, listeners, setNodeRef, transform, transition, isDragging } = useSortable({ id: preset.id, disabled: pending })
    const Icon = AUDIENCE_PRESET_ICON[preset.icone]
    const filtros = preset.filtros as SegmentInput["filtros"]
    const resumo = activeFilterKeys(filtros)
        .map((key) => filterText(filtros, key).value)
        .filter(Boolean)
        .join(" · ")

    return (
        <motion.li variants={listItem} initial="hidden" animate="visible" exit="exit" className="list-none" data-testid={`audience-preset-${preset.id}`}>
            <div ref={setNodeRef} style={{ transform: CSS.Transform.toString(transform), transition }} className={cn("flex items-center gap-3 px-2 py-2.5", isDragging && "relative z-10 rounded-md bg-surface-raised shadow-overlay ring-2 ring-[color-mix(in_oklab,var(--sp-background-brand-bold)_40%,transparent)]")}>
                <button type="button" className="cursor-grab rounded p-1 text-subtlest hover:text-default active:cursor-grabbing" aria-label={`Mover ${preset.nome}`} disabled={pending} {...attributes} {...listeners}>
                    <GripVertical className="h-4 w-4" aria-hidden />
                </button>
                <span className={cn("flex h-8 w-8 shrink-0 items-center justify-center rounded-md", preset.ativo ? "bg-brand-subtlest text-brand" : "bg-neutral text-subtlest")} aria-hidden>
                    <Icon className="h-4 w-4" />
                </span>
                <div className="min-w-0 flex-1">
                    <p className="flex flex-wrap items-center gap-1.5 text-sm font-medium">
                        {preset.nome}
                        {preset.padrao && <Lozenge appearance="information">Padrão</Lozenge>}
                        {!preset.ativo && <Lozenge>Inativo</Lozenge>}
                    </p>
                    <p className="truncate text-xs text-subtlest">{preset.descricao || resumo}</p>
                    {preset.descricao && resumo && <p className="truncate text-[11px] text-subtlest">{resumo}</p>}
                </div>
                <div className="flex shrink-0 items-center gap-2">
                    <Switch label={preset.nome} isLabelHidden checked={preset.ativo} aria-label={preset.ativo ? `Desativar ${preset.nome}` : `Ativar ${preset.nome}`} disabled={pending} onCheckedChange={onToggle} />
                    {!pending && <IconAction icon={Pencil} label={`Editar ${preset.nome}`} onClick={onEdit} />}
                </div>
            </div>
        </motion.li>
    )
}
