"use client"

import { useState } from "react"
import { closestCenter, DndContext, KeyboardSensor, PointerSensor, useSensor, useSensors, type DragEndEvent } from "@dnd-kit/core"
import { arrayMove, SortableContext, sortableKeyboardCoordinates, verticalListSortingStrategy } from "@dnd-kit/sortable"
import { AnimatePresence, motion } from "framer-motion"
import { Sparkles } from "lucide-react"
import { Button } from "@/components/zaturno/button"
import { Skeleton } from "@/components/zaturno/skeleton"
import { EmptyState } from "@/components/feedback/EmptyState"
import { ErrorState } from "@/components/feedback/ErrorState"
import { apiErrorMessage } from "@/lib/api"
import { AUDIENCE_PRESETS_MAX } from "../constants"
import type { AudiencePresetDto } from "../types"
import { useAudiencePresets, useAudiencePresetsRealtime, useReorderAudiencePresets, useSaveAudiencePreset } from "../hooks/useAudiencePresets"
import { AudiencePresetDialog } from "./AudiencePresetDialog"
import { AudiencePresetRow } from "./AudiencePresetRow"

const fade = { initial: { opacity: 0 }, animate: { opacity: 1 }, exit: { opacity: 0 }, transition: { duration: 0.18 } }

/**
 * Aba "Públicos prontos" (#197): os públicos que aparecem na etapa Segmento da campanha, na ordem desta
 * lista (arraste para reordenar). Criar, editar, ativar e desativar; os cinco padrão vêm prontos.
 */
export function AudiencePresetsTab() {
    const presets = useAudiencePresets()
    const save = useSaveAudiencePreset()
    const reorder = useReorderAudiencePresets()
    useAudiencePresetsRealtime()
    const [editing, setEditing] = useState<AudiencePresetDto | "novo" | null>(null)
    const sensors = useSensors(useSensor(PointerSensor, { activationConstraint: { distance: 4 } }), useSensor(KeyboardSensor, { coordinateGetter: sortableKeyboardCoordinates }))
    const items = presets.data ?? []

    const onDragEnd = ({ active, over }: DragEndEvent) => {
        if (!over || active.id === over.id) return
        const ids = items.map((item) => item.id)
        reorder.mutate(arrayMove(ids, ids.indexOf(String(active.id)), ids.indexOf(String(over.id))))
    }

    return (
        <AnimatePresence mode="wait" initial={false}>
            {presets.isLoading ? (
                <motion.div key="loading" {...fade} className="space-y-3" aria-busy="true" aria-label="Carregando os públicos prontos">
                    <Skeleton shape="rect" className="h-48" />
                </motion.div>
            ) : presets.isError || !presets.data ? (
                <motion.div key="error" {...fade}>
                    <ErrorState title="Não foi possível carregar os públicos prontos" description={apiErrorMessage(presets.error, "Tente novamente.")} onRetry={() => void presets.refetch()} />
                </motion.div>
            ) : (
                <motion.section key="content" {...fade} className="rounded-md border bg-card p-4" aria-labelledby="publicos-title">
                    <div className="flex flex-wrap items-start justify-between gap-2">
                        <div>
                            <h2 id="publicos-title" className="text-sm font-semibold">
                                Públicos prontos
                            </h2>
                            <p className="mt-0.5 text-xs text-subtlest">Aparecem na etapa Segmento da campanha, nesta ordem. Um clique aplica os filtros; a campanha guarda os filtros, então editar um público não muda campanhas que já o usaram.</p>
                        </div>
                        <Button appearance="primary" size="sm" iconBefore="plus" onClick={() => setEditing("novo")} disabled={items.length >= AUDIENCE_PRESETS_MAX} title={items.length >= AUDIENCE_PRESETS_MAX ? `Limite de ${AUDIENCE_PRESETS_MAX} públicos prontos` : undefined}>
                            Novo público pronto
                        </Button>
                    </div>
                    {items.length === 0 ? (
                        <EmptyState icon={Sparkles} title="Nenhum público pronto." description="Crie públicos com os filtros que a empresa usa sempre." actionLabel="Novo público pronto" onAction={() => setEditing("novo")} className="py-8" />
                    ) : (
                        <DndContext sensors={sensors} collisionDetection={closestCenter} onDragEnd={onDragEnd}>
                            <SortableContext items={items.map((item) => item.id)} strategy={verticalListSortingStrategy}>
                                <ul className="mt-3 divide-y">
                                    <AnimatePresence initial={false}>
                                        {items.map((item) => (
                                            <AudiencePresetRow
                                                key={item.id}
                                                preset={item}
                                                onEdit={() => setEditing(item)}
                                                onToggle={(ativo) => save.mutate({ id: item.id, data: { ativo }, successMessage: ativo ? "Público pronto ativado." : "Público pronto desativado." })}
                                            />
                                        ))}
                                    </AnimatePresence>
                                </ul>
                            </SortableContext>
                        </DndContext>
                    )}
                    <AudiencePresetDialog
                        open={editing !== null}
                        onOpenChange={(open) => !open && setEditing(null)}
                        preset={editing === "novo" ? null : editing}
                        saving={save.isPending}
                        onSubmit={async (data) => {
                            const target = editing === "novo" ? null : editing
                            const result = await save.mutateAsync({ id: target?.id ?? null, data, successMessage: target ? "Público pronto atualizado." : "Público pronto incluído." }).catch(() => null)
                            return Boolean(result)
                        }}
                    />
                </motion.section>
            )}
        </AnimatePresence>
    )
}
