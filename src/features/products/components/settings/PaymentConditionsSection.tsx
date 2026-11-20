"use client"

import { useState } from "react"
import { closestCenter, DndContext, KeyboardSensor, PointerSensor, useSensor, useSensors, type DragEndEvent } from "@dnd-kit/core"
import { arrayMove, SortableContext, sortableKeyboardCoordinates, verticalListSortingStrategy } from "@dnd-kit/sortable"
import { AnimatePresence, motion } from "framer-motion"
import { ChevronDown, CreditCard } from "lucide-react"
import { Button } from "@/components/zaturno/button"
import { Card } from "@/components/zaturno/card"
import { Skeleton } from "@/components/zaturno/skeleton"
import { ErrorState } from "@/components/feedback/ErrorState"
import { apiErrorMessage } from "@/lib/api"
import { PAYMENT_CONDITION_LIMITS } from "../../constants"
import type { PaymentConditionDto } from "../../types"
import { useArchivePaymentCondition, usePaymentConditions, usePaymentConditionsRealtime, useReorderPaymentConditions } from "../../hooks/usePaymentConditions"
import { PaymentConditionFormDialog } from "./PaymentConditionFormDialog"
import { PaymentConditionRow } from "./PaymentConditionRow"

/**
 * Condições de pagamento da empresa (Configurações › Produtos): a base fica fixa no topo; as demais
 * são criadas, renomeadas, arquivadas/restauradas e ordenadas arrastando. A ordem é a das colunas de
 * preço no produto e na planilha.
 */
export function PaymentConditionsSection({ canManage }: { canManage: boolean }) {
    const { data, isLoading, isError, error, refetch } = usePaymentConditions()
    usePaymentConditionsRealtime()
    const reorder = useReorderPaymentConditions()
    const archive = useArchivePaymentCondition()
    const [editing, setEditing] = useState<PaymentConditionDto | "nova" | null>(null)
    const [showArchived, setShowArchived] = useState(false)
    const sensors = useSensors(useSensor(PointerSensor, { activationConstraint: { distance: 4 } }), useSensor(KeyboardSensor, { coordinateGetter: sortableKeyboardCoordinates }))

    if (isLoading) {
        return (
            <div className="space-y-3 rounded-md border bg-card p-4" aria-busy="true">
                <Skeleton shape="rect" width="33%" className="h-6" />
                {Array.from({ length: 3 }, (_, index) => (
                    <Skeleton key={index} shape="rect" className="h-12" />
                ))}
            </div>
        )
    }
    if (isError || !data) {
        return (
            <div className="rounded-md border bg-card">
                <ErrorState title="Não foi possível carregar as condições" description={apiErrorMessage(error, "Tente novamente em instantes.")} onRetry={() => void refetch()} />
            </div>
        )
    }

    const base = data.filter((item) => item.base)
    const others = data.filter((item) => !item.base && !item.arquivado)
    const archived = data.filter((item) => item.arquivado)
    const full = base.length + others.length >= PAYMENT_CONDITION_LIMITS.ativas
    const row = (condition: PaymentConditionDto) => (
        <PaymentConditionRow
            key={condition.id}
            condition={condition}
            canManage={canManage}
            busy={archive.isPending && archive.variables?.condition.id === condition.id}
            onEdit={() => setEditing(condition)}
            onArchive={() => archive.mutate({ condition, arquivado: !condition.arquivado })}
        />
    )

    const onDragEnd = ({ active, over }: DragEndEvent) => {
        if (!over || active.id === over.id) return
        const ids = others.map((item) => item.id)
        reorder.mutate(arrayMove(ids, ids.indexOf(String(active.id)), ids.indexOf(String(over.id))))
    }

    return (
        <Card
            title="Condições de pagamento"
            icon={<CreditCard aria-hidden />}
            description={`Cada condição é uma coluna de preço do produto, em cada UF. ${base.length + others.length} de ${PAYMENT_CONDITION_LIMITS.ativas} condições ativas.`}
            actions={
                canManage && (
                    <Button size="sm" appearance="primary" iconBefore="plus" onClick={() => setEditing("nova")} disabled={full} title={full ? "Limite atingido: arquive uma condição antes" : undefined}>
                        Nova condição
                    </Button>
                )
            }
            className="gap-0"
        >
            <ul className="mt-2 divide-y">{base.map(row)}</ul>
            <DndContext sensors={sensors} collisionDetection={closestCenter} onDragEnd={onDragEnd}>
                <SortableContext items={others.map((item) => item.id)} strategy={verticalListSortingStrategy}>
                    <ul className="divide-y border-t">
                        <AnimatePresence initial={false}>{others.map(row)}</AnimatePresence>
                    </ul>
                </SortableContext>
            </DndContext>
            {others.length === 0 && <p className="px-2 py-3 text-xs text-muted-foreground">Só a condição base. Crie as parceladas (2x, 3x…) se a empresa vende com preço diferente por parcelamento.</p>}

            {archived.length > 0 && (
                <div className="mt-3 border-t pt-3">
                    <button type="button" onClick={() => setShowArchived((value) => !value)} aria-expanded={showArchived} className="flex items-center gap-1.5 text-xs font-medium text-muted-foreground hover:text-foreground">
                        <motion.span animate={{ rotate: showArchived ? 0 : -90 }} transition={{ duration: 0.15 }} className="inline-flex">
                            <ChevronDown className="h-3.5 w-3.5" aria-hidden />
                        </motion.span>
                        Arquivadas ({archived.length})
                    </button>
                    <AnimatePresence initial={false}>
                        {showArchived && (
                            <motion.ul key="arquivadas" initial={{ opacity: 0, height: 0 }} animate={{ opacity: 1, height: "auto" }} exit={{ opacity: 0, height: 0 }} transition={{ duration: 0.2 }} className="divide-y overflow-hidden">
                                {archived.map(row)}
                            </motion.ul>
                        )}
                    </AnimatePresence>
                </div>
            )}

            <PaymentConditionFormDialog open={editing !== null} onOpenChange={(open) => !open && setEditing(null)} condition={editing && editing !== "nova" ? editing : undefined} />
        </Card>
    )
}
