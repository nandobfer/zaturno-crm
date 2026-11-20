"use client"

import { closestCenter, DndContext, KeyboardSensor, PointerSensor, useSensor, useSensors, type DragEndEvent } from "@dnd-kit/core"
import { arrayMove, SortableContext, sortableKeyboardCoordinates, useSortable, verticalListSortingStrategy } from "@dnd-kit/sortable"
import { CSS } from "@dnd-kit/utilities"
import { motion } from "framer-motion"
import { GripVertical, LayoutPanelTop } from "lucide-react"
import { toast } from "sonner"
import { Switch } from "@/components/zaturno/switch"
import { listContainer, listItem } from "@/components/motion/presets"
import { cn } from "@/lib/zaturno/utils"
import { PANEL_DESCRIPTION, PANEL_LABEL, type PanelSetting } from "@/features/data-sources/panels/config"
import { useUpdateClientPanels } from "../../hooks/useCustomFields"

interface SourcePanelTogglesProps {
    /** Nome da fonte dona dos clientes, ou `null` sem fonte. */
    fonte: string | null
    /** Painéis que a fonte oferece, na ordem da empresa; vazio = a seção não aparece (sem integração com painéis, ou ela não é a fonte). */
    paineis: PanelSetting[]
    canManage: boolean
}

function PanelRow({ setting, canManage, onToggle }: { setting: PanelSetting; canManage: boolean; onToggle: (ativo: boolean) => void }) {
    const { attributes, listeners, setNodeRef, transform, transition, isDragging } = useSortable({ id: setting.painel, disabled: !canManage })
    const id = `painel-${setting.painel}`
    return (
        <motion.li variants={listItem} className="list-none">
            <div ref={setNodeRef} style={{ transform: CSS.Transform.toString(transform), transition }} className={cn("flex items-center gap-3 px-1 py-2.5", isDragging && "relative z-10 rounded-md bg-background shadow-lg ring-2 ring-primary/40")}>
                {canManage ? (
                    <button type="button" className="cursor-grab rounded p-1 text-muted-foreground hover:text-foreground active:cursor-grabbing" aria-label={`Mover ${PANEL_LABEL[setting.painel]}`} {...attributes} {...listeners}>
                        <GripVertical className="h-4 w-4" aria-hidden />
                    </button>
                ) : (
                    <span className="w-6" aria-hidden />
                )}
                <label htmlFor={id} className={cn("min-w-0 flex-1 cursor-pointer", !setting.ativo && "opacity-60")}>
                    <span className="block text-sm">{PANEL_LABEL[setting.painel]}</span>
                    <span className="block text-xs text-muted-foreground">{PANEL_DESCRIPTION[setting.painel]}</span>
                </label>
                <Switch id={id} label={`Mostrar ${PANEL_LABEL[setting.painel]} na ficha`} isLabelHidden checked={setting.ativo} onCheckedChange={onToggle} disabled={!canManage} />
            </div>
        </motion.li>
    )
}

/**
 * "Painéis do {fonte}": os cartões lidos na hora na fonte (compras, crédito, frota) — ligar/desligar
 * e arrastar para ordenar, para todos da empresa. As permissões de cada painel continuam valendo.
 */
export function SourcePanelToggles({ fonte, paineis, canManage }: SourcePanelTogglesProps) {
    const update = useUpdateClientPanels()
    const sensors = useSensors(useSensor(PointerSensor, { activationConstraint: { distance: 4 } }), useSensor(KeyboardSensor, { coordinateGetter: sortableKeyboardCoordinates }))
    const ids = paineis.map((setting) => setting.painel)
    // Sem fonte com painéis (white label, integração desligada ou outra fonte) não há o que ler nem configurar:
    // a seção some. A configuração fica gravada e volta, como estava, com a integração.
    if (paineis.length === 0) return null

    const onDragEnd = ({ active, over }: DragEndEvent) => {
        if (!over || active.id === over.id) return
        update.mutate(arrayMove(paineis, ids.indexOf(active.id as PanelSetting["painel"]), ids.indexOf(over.id as PanelSetting["painel"])))
    }
    const toggle = (painel: PanelSetting["painel"], ativo: boolean) =>
        update.mutate(
            paineis.map((setting) => (setting.painel === painel ? { ...setting, ativo } : setting)),
            { onSuccess: () => toast.success(ativo ? `"${PANEL_LABEL[painel]}" ligado: aparece na ficha.` : `"${PANEL_LABEL[painel]}" desligado: some da ficha para todos.`) },
        )

    return (
        <section className="rounded-md border bg-card p-4" aria-labelledby="paineis-fonte-title">
            <h2 id="paineis-fonte-title" className="flex items-center gap-1.5 text-sm font-semibold">
                <LayoutPanelTop className="h-4 w-4 text-primary" aria-hidden />
                Painéis do {fonte}
            </h2>
            <p className="mt-0.5 text-xs text-muted-foreground">Lidos na hora no {fonte}, nada fica gravado. Desligar tira o painel da ficha para todos; a ordem aqui é a da ficha.</p>
            <DndContext sensors={sensors} collisionDetection={closestCenter} onDragEnd={onDragEnd}>
                <SortableContext items={ids} strategy={verticalListSortingStrategy}>
                    <motion.ul variants={listContainer} initial="hidden" animate="visible" className="mt-2 divide-y">
                        {paineis.map((setting) => (
                            <PanelRow key={setting.painel} setting={setting} canManage={canManage} onToggle={(ativo) => toggle(setting.painel, ativo)} />
                        ))}
                    </motion.ul>
                </SortableContext>
            </DndContext>
        </section>
    )
}
