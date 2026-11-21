"use client"

import type { ReactNode } from "react"
import { Button } from "@/components/zaturno/button"
import { EmptyState } from "@/components/zaturno/empty-state"
import { SortableList, type DragHandleProps } from "@/components/crm/sortable-list"

interface LandingItemsShellProps<T> {
    items: readonly T[]
    getId: (item: T) => string
    label: string
    itemName: (item: T, index: number) => string
    max: number
    min: number
    addLabel: string
    onAdd: () => void
    onReorder: (ids: string[]) => void
    renderItem: (item: T, index: number, drag: DragHandleProps) => ReactNode
    disabled?: boolean
    error?: string
    emptyTitle: string
}

/** Lista editável do rascunho: arrastar para reordenar, adicionar até o limite e o erro da lista. */
export function LandingItemsShell<T>({ items, getId, label, itemName, max, min, addLabel, onAdd, onReorder, renderItem, disabled, error, emptyTitle }: LandingItemsShellProps<T>) {
    const index = (item: T) => items.indexOf(item)
    return (
        <div className="flex flex-col gap-200">
            {items.length ? (
                <SortableList
                    items={items}
                    getId={getId}
                    label={label}
                    disabled={disabled}
                    handleLabel={(item) => `Arrastar ${itemName(item, index(item))}`}
                    handleTooltip="Arraste para mudar a ordem na página"
                    onReorder={onReorder}
                    renderItem={(item, drag) => renderItem(item, index(item), drag)}
                />
            ) : (
                <EmptyState size="sm" icon="plus" title={emptyTitle} description={`Adicione até ${max}.`} />
            )}
            {error && (
                <p role="alert" className="text-body-small text-danger">
                    {error}
                </p>
            )}
            <div className="flex flex-wrap items-center justify-between gap-100">
                <span className="text-body-small text-subtle">
                    {items.length} de {max}
                    {min > 0 ? ` (mínimo ${min})` : ""}
                </span>
                <Button type="button" size="sm" iconBefore="plus" disabled={disabled || items.length >= max} onClick={onAdd}>
                    {addLabel}
                </Button>
            </div>
        </div>
    )
}
