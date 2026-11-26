"use client"

import { useMemo, useRef, useState, type ReactNode } from "react"
import { DndContext, DragOverlay, closestCenter, type DragStartEvent, type Modifier } from "@dnd-kit/core"
import { SortableContext, verticalListSortingStrategy } from "@dnd-kit/sortable"
import { WIDE_LIST_QUERY } from "@/components/crm/wide-list"
import { useMediaQuery } from "@/hooks/useMediaQuery"
import { useRoleReorder } from "../hooks/useRoleReorder"
import { RoleSortableCards } from "./RoleSortableCards"
import { RoleCells, RoleSortableRow } from "./RoleTableRow"
import type { IRole } from "../types"

/**
 * A LINHA ARRASTADA NÃO SAI DO `<tbody>` (copiado do Smart Desk): limitar o transform ao corpo da
 * tabela impede que a linha estique a área rolável da div `overflow-x-auto`. Eixo X zerado.
 */
export const restringirAoCorpoDaTabela: Modifier = ({ transform, draggingNodeRect, containerNodeRect }) => {
    if (!draggingNodeRect || !containerNodeRect) return transform
    const acima = containerNodeRect.top - draggingNodeRect.top
    const abaixo = containerNodeRect.bottom - draggingNodeRect.bottom
    return { ...transform, x: 0, y: Math.min(Math.max(transform.y, acima), abaixo) }
}

/** Fora do componente: identidade estável. */
const MODIFICADORES = [restringirAoCorpoDaTabela]

const TH = "p-3 text-left text-xs font-medium uppercase tracking-wider text-muted-foreground"

export interface RoleSortableTableProps {
    roles: IRole[]
    mostrarOrdem: boolean
    podeReordenar: (role: IRole) => boolean
    /** Nova ordem completa da lista exibida, depois de soltar. */
    onReorder: (ids: string[]) => void
    onEdit: (role: IRole) => void
    onDelete: (role: IRole) => void
    /** Selo ao lado do nome (tela da empresa, ZC-26). */
    renderBadge?: (role: IRole) => ReactNode
    /** Linha só com "Visualizar" (tela da empresa, ZC-26). */
    isReadOnly?: (role: IRole) => boolean
}

/**
 * A ORDEM DA LISTA É A HIERARQUIA (como no Discord), e arrastar é a única forma de defini-la.
 * A partir de 768 px, tabela; abaixo, cards com a mesma alça de arrastar (`RoleSortableCards`, ZC-57). Enquanto a
 * largura não é conhecida (hidratação), nada é desenhado para não piscar o formato errado.
 */
export function RoleSortableTable(props: RoleSortableTableProps) {
    const isWide = useMediaQuery(WIDE_LIST_QUERY)
    if (isWide === null) return null
    return isWide ? <RoleTableView {...props} /> : <RoleSortableCards {...props} />
}

/**
 * Quem segue o ponteiro é a cópia no `DragOverlay` (portal `position: fixed`), com as larguras
 * lidas do `<thead>` no início do gesto.
 */
function RoleTableView({ roles, mostrarOrdem, podeReordenar, onReorder, onEdit, onDelete, renderBadge, isReadOnly }: RoleSortableTableProps) {
    const reorder = useRoleReorder(roles, podeReordenar, onReorder)
    const cargoArrastado = reorder.arrastado
    const [larguras, setLarguras] = useState<number[]>([])
    const tabelaRef = useRef<HTMLTableElement>(null)

    /**
     * A div da tabela não rola sozinha durante o arraste: o `overflow-x-auto` a torna candidata a
     * auto-scroll do dnd-kit; `canScroll=false` faz o dnd-kit pular para o ancestral que rola a página.
     */
    const wrapperRolagemRef = useRef<HTMLDivElement>(null)
    const autoScroll = useMemo(() => ({ canScroll: (element: Element) => element !== wrapperRolagemRef.current }), [])

    const handleDragStart = (event: DragStartEvent) => {
        reorder.onDragStart(event)
        const cabecalho = tabelaRef.current?.tHead?.rows[0]
        if (cabecalho) setLarguras(Array.from(cabecalho.cells).map((celula) => celula.getBoundingClientRect().width))
    }

    return (
        <div ref={wrapperRolagemRef} className="overflow-x-auto">
            <table ref={tabelaRef} className="w-full">
                <thead>
                    <tr className="border-b">
                        {mostrarOrdem && <th className="w-[1%] p-3" aria-label="Ordem" />}
                        <th className={`w-[1%] ${TH} text-center`}>Status</th>
                        <th className={TH}>Perfil</th>
                        <th className={TH}>Permissões</th>
                        <th className={TH}>Escopos</th>
                        <th className={TH}>Membros</th>
                        <th className={`w-[1%] ${TH} text-center`}>Ações</th>
                    </tr>
                </thead>
                <DndContext
                    sensors={reorder.sensors}
                    collisionDetection={closestCenter}
                    onDragStart={handleDragStart}
                    onDragEnd={reorder.onDragEnd}
                    onDragCancel={reorder.onDragCancel}
                    autoScroll={autoScroll}
                    modifiers={MODIFICADORES}
                >
                    <SortableContext items={roles.map((r) => r._id)} strategy={verticalListSortingStrategy}>
                        <tbody>
                            {roles.map((role) => (
                                <RoleSortableRow
                                    key={role._id}
                                    role={role}
                                    mostrarOrdem={mostrarOrdem}
                                    arrastavel={podeReordenar(role)}
                                    onEdit={() => onEdit(role)}
                                    onDelete={() => onDelete(role)}
                                    badge={renderBadge?.(role)}
                                    somenteLeitura={isReadOnly?.(role)}
                                />
                            ))}
                        </tbody>
                    </SortableContext>

                    {/* `<table>` em volta porque `<tr>` fora de tabela não renderiza; `pointer-events-none`
                        evita abrir o tooltip da contagem no meio do arraste. */}
                    <DragOverlay>
                        {cargoArrastado && (
                            <table
                                className="pointer-events-none border-collapse bg-background shadow-lg"
                                style={{ tableLayout: "fixed", width: larguras.reduce((soma, l) => soma + l, 0) || undefined }}
                            >
                                <tbody>
                                    <tr className="border-b">
                                        <RoleCells
                                            role={cargoArrastado}
                                            mostrarOrdem={mostrarOrdem}
                                            arrastavel={podeReordenar(cargoArrastado)}
                                            larguras={larguras}
                                            badge={renderBadge?.(cargoArrastado)}
                                            arrastando
                                        />
                                    </tr>
                                </tbody>
                            </table>
                        )}
                    </DragOverlay>
                </DndContext>
            </table>
        </div>
    )
}
