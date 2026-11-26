"use client"

import { useState } from "react"
import { MouseSensor, TouchSensor, useSensor, useSensors, type DragEndEvent, type DragStartEvent, type Modifier } from "@dnd-kit/core"
import { nextRoleOrder } from "../utils/role-reorder"
import type { IRole } from "../types"

/** Eixo X zerado: o perfil arrastado só sobe e desce (tabela e cards). */
export const somenteVertical: Modifier = ({ transform }) => ({ ...transform, x: 0 })

/**
 * Arrastar para reordenar perfis, em comum entre a tabela e os cards do celular: sensores (o clique não vira arraste;
 * no toque, segurar 120 ms para não brigar com a rolagem), o perfil em arraste e a nova ordem ao soltar.
 */
export function useRoleReorder(roles: IRole[], podeReordenar: (role: IRole) => boolean, onReorder: (ids: string[]) => void) {
    const [arrastado, setArrastado] = useState<IRole | null>(null)
    const sensors = useSensors(
        // `distance: 6` evita que um clique vire um arraste de 1px.
        useSensor(MouseSensor, { activationConstraint: { distance: 6 } }),
        useSensor(TouchSensor, { activationConstraint: { delay: 120, tolerance: 8 } }),
    )

    const onDragStart = (event: DragStartEvent) => setArrastado(roles.find((role) => role._id === String(event.active.id)) ?? null)
    const onDragEnd = ({ active, over }: DragEndEvent) => {
        setArrastado(null)
        const proxima = nextRoleOrder(roles, String(active.id), over ? String(over.id) : null, podeReordenar)
        if (proxima) onReorder(proxima)
    }
    const onDragCancel = () => setArrastado(null)

    return { sensors, arrastado, onDragStart, onDragEnd, onDragCancel }
}
