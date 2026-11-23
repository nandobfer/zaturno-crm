"use client"

import type { ReactNode } from "react"
import { CalendarPlus, FileText, KanbanSquare, ListPlus, MapPinCheck, MoreHorizontal, Plus } from "lucide-react"
import { Button } from "@/components/ui/button"
import {
    DropdownMenu,
    DropdownMenuContent,
    DropdownMenuItem,
    DropdownMenuSub,
    DropdownMenuSubContent,
    DropdownMenuSubTrigger,
    DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu"
import { DEFAULT_FUNNEL_BOARD, creatableColumns, type FunnelColumnDto } from "@/features/funnel/board"
import { useFunnelBoard } from "@/features/funnel/hooks/useFunnelBoard"

interface ClientActionsMenuProps {
    clientName: string
    onOpenProfile: () => void
    /** Lead em andamento: "Abrir lead" no lugar de "Criar lead". */
    hasLead?: boolean
    /** "Abrir lead" (precisa ver o Funil). */
    onOpenLead?: () => void
    /** "Criar lead ▸ etapa" (só com permissão de criar lead e sem lead em andamento). */
    onCreateLead?: (etapa: string) => void
    /** "Agendar compromisso" e "Nova tarefa" com o cliente preenchido (só com "Tarefas e Agenda"). */
    onSchedule?: () => void
    onNewTask?: () => void
    /** "Fazer check-in" (Visitas ligado e `visits.checkin`, issue #51). */
    onCheckIn?: () => void
    /** Itens extras no fim do menu. */
    children?: ReactNode
}

/** Menu "…" de um cliente da Minha carteira e do Bolsão: Abrir a ficha, Criar lead / Abrir lead, Agendar compromisso e Nova tarefa. */
export function ClientActionsMenu({ clientName, onOpenProfile, hasLead = false, onOpenLead, onCreateLead, onSchedule, onNewTask, onCheckIn, children }: ClientActionsMenuProps) {
    const { board } = useFunnelBoard()
    // Sem o quadro carregado, valem as colunas de fábrica (mesmo critério dos rótulos em `labelOf`/`colorOf`).
    const creatable: FunnelColumnDto[] = creatableColumns(board ?? DEFAULT_FUNNEL_BOARD)
    return (
        <DropdownMenu>
            <DropdownMenuTrigger asChild>
                <Button size="icon" variant="ghost" className="h-8 w-8" aria-label={`Ações de ${clientName}`} onClick={(event) => event.stopPropagation()}>
                    <MoreHorizontal className="h-4 w-4" aria-hidden />
                </Button>
            </DropdownMenuTrigger>
            <DropdownMenuContent align="end" onClick={(event) => event.stopPropagation()}>
                <DropdownMenuItem onSelect={onOpenProfile}>
                    <FileText className="mr-2 h-4 w-4" aria-hidden /> Abrir a ficha
                </DropdownMenuItem>
                {hasLead && onOpenLead && (
                    <DropdownMenuItem onSelect={onOpenLead}>
                        <KanbanSquare className="mr-2 h-4 w-4" aria-hidden /> Abrir lead
                    </DropdownMenuItem>
                )}
                {!hasLead && onCreateLead && (
                    <DropdownMenuSub>
                        <DropdownMenuSubTrigger>
                            <Plus className="mr-2 h-4 w-4" aria-hidden /> Criar lead
                        </DropdownMenuSubTrigger>
                        <DropdownMenuSubContent>
                            {creatable.map((column) => (
                                <DropdownMenuItem key={column.key} onSelect={() => onCreateLead(column.key)}>
                                    {column.nome}
                                </DropdownMenuItem>
                            ))}
                        </DropdownMenuSubContent>
                    </DropdownMenuSub>
                )}
                {onCheckIn && (
                    <DropdownMenuItem onSelect={onCheckIn}>
                        <MapPinCheck className="mr-2 h-4 w-4" aria-hidden /> Fazer check-in
                    </DropdownMenuItem>
                )}
                {onSchedule && (
                    <DropdownMenuItem onSelect={onSchedule}>
                        <CalendarPlus className="mr-2 h-4 w-4" aria-hidden /> Agendar compromisso
                    </DropdownMenuItem>
                )}
                {onNewTask && (
                    <DropdownMenuItem onSelect={onNewTask}>
                        <ListPlus className="mr-2 h-4 w-4" aria-hidden /> Nova tarefa
                    </DropdownMenuItem>
                )}
                {children}
            </DropdownMenuContent>
        </DropdownMenu>
    )
}
