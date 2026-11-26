"use client"

import type { HTMLAttributes, ReactNode } from "react"
import { DndContext, DragOverlay, closestCenter } from "@dnd-kit/core"
import { SortableContext, useSortable, verticalListSortingStrategy } from "@dnd-kit/sortable"
import { CSS } from "@dnd-kit/utilities"
import { GripVertical, Lock, Users } from "lucide-react"
import { StatusPill } from "@/features/cadastros/components/StatusPill"
import { cn } from "@/lib/utils"
import { somenteVertical, useRoleReorder } from "../hooks/useRoleReorder"
import { RoleChip } from "./permissions/RoleChip"
import { RoleScopeBadges } from "./permissions/RoleScopeBadges"
import { PermissionCount, RoleActions } from "./RoleTableRow"
import type { RoleSortableTableProps } from "./RoleSortableTable"
import type { IRole } from "../types"

const MODIFICADORES = [somenteVertical]

interface RoleCardProps {
    role: IRole
    mostrarOrdem: boolean
    arrastavel: boolean
    alcaProps?: HTMLAttributes<HTMLButtonElement>
    arrastando?: boolean
    badge?: ReactNode
    somenteLeitura?: boolean
    onEdit?: () => void
    onDelete?: () => void
}

/** O conteúdo do card (sem `useSortable`): desenhado na lista e na cópia que segue o dedo no `DragOverlay`. */
function RoleCardBody({ role, mostrarOrdem, arrastavel, alcaProps, arrastando, badge, somenteLeitura, onEdit, onDelete }: RoleCardProps) {
    const membros = role.usuariosCount ?? 0
    return (
        <div className="flex items-start gap-2 rounded-md border bg-background p-3">
            {mostrarOrdem &&
                (arrastavel ? (
                    <button
                        type="button"
                        aria-label={`Reordenar ${role.nome}`}
                        onClick={(event) => event.stopPropagation()}
                        className={cn("-ml-1 flex size-8 shrink-0 touch-none items-center justify-center rounded-md text-muted-foreground/50 hover:text-muted-foreground", arrastando ? "cursor-grabbing" : "cursor-grab")}
                        {...alcaProps}
                    >
                        <GripVertical size={16} />
                    </button>
                ) : (
                    <span className="-ml-1 flex size-8 shrink-0 items-center justify-center text-muted-foreground/35" aria-label={`Posição protegida de ${role.nome}`} title="Você só pode reordenar perfis abaixo do seu perfil mais alto">
                        <Lock size={14} />
                    </span>
                ))}
            <div className="flex min-w-0 flex-1 flex-col gap-2">
                <div className="flex items-start justify-between gap-2">
                    <div className="flex min-w-0 flex-wrap items-center gap-2">
                        <RoleChip cargo={role} />
                        {badge}
                    </div>
                    <StatusPill active={role.ativo} />
                </div>
                {role.descricao && <p className="break-words text-[11px] text-muted-foreground">{role.descricao}</p>}
                <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-muted-foreground">
                    <span className="flex items-center gap-1">
                        Permissões: <PermissionCount role={role} />
                    </span>
                    <span className="flex items-center gap-1.5">
                        <Users size={12} className="text-primary/70" />
                        <span className="font-semibold tabular-nums">{membros}</span> {membros === 1 ? "usuário" : "usuários"}
                    </span>
                </div>
                <RoleScopeBadges escopos={role.escopos} />
                {!arrastando && <RoleActions role={role} onEdit={onEdit} onDelete={onDelete} somenteLeitura={somenteLeitura} className="justify-end border-t pt-2" />}
            </div>
        </div>
    )
}

function RoleSortableCard(props: RoleCardProps) {
    const { attributes, listeners, setNodeRef, transform, transition, isDragging } = useSortable({ id: props.role._id, disabled: !props.arrastavel })
    return (
        <li ref={setNodeRef} style={{ transform: CSS.Translate.toString(transform), transition }} className={cn("list-none", isDragging && "opacity-0")} data-testid="role-card">
            <RoleCardBody {...props} arrastando={isDragging} alcaProps={{ ...attributes, ...listeners } as HTMLAttributes<HTMLButtonElement>} />
        </li>
    )
}

/**
 * Perfis em cards, abaixo de 768 px (ZC-57). A ordem continua sendo a hierarquia: o card é arrastado pela alça (no toque,
 * segurando um instante), com a mesma regra e o mesmo cadeado dos protegidos da tabela.
 */
export function RoleSortableCards({ roles, mostrarOrdem, podeReordenar, onReorder, onEdit, onDelete, renderBadge, isReadOnly }: RoleSortableTableProps) {
    const reorder = useRoleReorder(roles, podeReordenar, onReorder)
    const arrastado = reorder.arrastado
    return (
        <DndContext sensors={reorder.sensors} collisionDetection={closestCenter} onDragStart={reorder.onDragStart} onDragEnd={reorder.onDragEnd} onDragCancel={reorder.onDragCancel} modifiers={MODIFICADORES}>
            <SortableContext items={roles.map((role) => role._id)} strategy={verticalListSortingStrategy}>
                <ul className="flex flex-col gap-2" aria-label="Perfis">
                    {roles.map((role) => (
                        <RoleSortableCard
                            key={role._id}
                            role={role}
                            mostrarOrdem={mostrarOrdem}
                            arrastavel={podeReordenar(role)}
                            badge={renderBadge?.(role)}
                            somenteLeitura={isReadOnly?.(role)}
                            onEdit={() => onEdit(role)}
                            onDelete={() => onDelete(role)}
                        />
                    ))}
                </ul>
            </SortableContext>
            <DragOverlay>{arrastado ? <div className="pointer-events-none shadow-lg">
                        <RoleCardBody role={arrastado} mostrarOrdem={mostrarOrdem} arrastavel badge={renderBadge?.(arrastado)} arrastando />
                    </div> : null}</DragOverlay>
        </DndContext>
    )
}
