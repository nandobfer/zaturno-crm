"use client"

import { CalendarClock, Check, FileText, History, MoreHorizontal, RotateCcw, UserRoundPlus, XCircle } from "lucide-react"
import { Button } from "@/components/ui/button"
import {
    DropdownMenu,
    DropdownMenuContent,
    DropdownMenuItem,
    DropdownMenuSeparator,
    DropdownMenuSub,
    DropdownMenuSubContent,
    DropdownMenuSubTrigger,
    DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu"
import type { CompanyMemberOption } from "@/features/companies/hooks/useCompanyDirectory"
import type { TaskDto } from "../types"

export interface TaskRowActions {
    onComplete: (task: TaskDto) => void
    /** Desfaz a conclusão (ZC-40). */
    onReopen: (task: TaskDto) => void
    onPostpone: (task: TaskDto) => void
    onCancel: (task: TaskDto) => void
    onHistory: (task: TaskDto) => void
    onOpenClient?: (task: TaskDto) => void
    /** Só para quem vê a equipe (gerente/Diretoria). */
    onReassign?: (task: TaskDto, member: CompanyMemberOption) => void
    members?: CompanyMemberOption[]
}

/** Menu "…" da tarefa: Concluir, Adiar, Repassar (equipe), Cancelar (abertas), Reabrir (concluídas), Histórico e Abrir a ficha. */
export function TaskActionsMenu({ task, actions }: { task: TaskDto; actions: TaskRowActions }) {
    const open = task.status === "aberta" || task.status === "atrasada"
    const members = (actions.members ?? []).filter((member) => member.id !== task.responsavelId)
    return (
        <DropdownMenu>
            <DropdownMenuTrigger asChild>
                <Button size="icon" variant="ghost" className="h-8 w-8" aria-label={`Ações da tarefa ${task.titulo}`} onClick={(event) => event.stopPropagation()}>
                    <MoreHorizontal className="h-4 w-4" aria-hidden />
                </Button>
            </DropdownMenuTrigger>
            <DropdownMenuContent align="end" onClick={(event) => event.stopPropagation()}>
                {open && (
                    <>
                        <DropdownMenuItem onSelect={() => actions.onComplete(task)}>
                            <Check className="mr-2 h-4 w-4" aria-hidden /> Concluir
                        </DropdownMenuItem>
                        <DropdownMenuItem onSelect={() => actions.onPostpone(task)}>
                            <CalendarClock className="mr-2 h-4 w-4" aria-hidden /> Adiar
                        </DropdownMenuItem>
                        {actions.onReassign && members.length > 0 && (
                            <DropdownMenuSub>
                                <DropdownMenuSubTrigger>
                                    <UserRoundPlus className="mr-2 h-4 w-4" aria-hidden /> Repassar
                                </DropdownMenuSubTrigger>
                                <DropdownMenuSubContent className="max-h-72 overflow-y-auto">
                                    {members.map((member) => (
                                        <DropdownMenuItem key={member.id} onSelect={() => actions.onReassign!(task, member)}>
                                            {member.nome}
                                        </DropdownMenuItem>
                                    ))}
                                </DropdownMenuSubContent>
                            </DropdownMenuSub>
                        )}
                        <DropdownMenuItem onSelect={() => actions.onCancel(task)} className="text-destructive focus:text-destructive">
                            <XCircle className="mr-2 h-4 w-4" aria-hidden /> Cancelar
                        </DropdownMenuItem>
                        <DropdownMenuSeparator />
                    </>
                )}
                {task.status === "concluida" && (
                    <>
                        <DropdownMenuItem onSelect={() => actions.onReopen(task)}>
                            <RotateCcw className="mr-2 h-4 w-4" aria-hidden /> Reabrir
                        </DropdownMenuItem>
                        <DropdownMenuSeparator />
                    </>
                )}
                <DropdownMenuItem onSelect={() => actions.onHistory(task)}>
                    <History className="mr-2 h-4 w-4" aria-hidden /> Histórico
                </DropdownMenuItem>
                {actions.onOpenClient && (
                    <DropdownMenuItem onSelect={() => actions.onOpenClient!(task)}>
                        <FileText className="mr-2 h-4 w-4" aria-hidden /> Abrir a ficha
                    </DropdownMenuItem>
                )}
            </DropdownMenuContent>
        </DropdownMenu>
    )
}
