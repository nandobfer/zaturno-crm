"use client"

import { motion } from "framer-motion"
import { Check } from "lucide-react"
import { InfiniteRowList } from "@/components/crm/infinite-row-list"
import { cn } from "@/lib/utils"
import { brasiliaDay } from "@/features/offers/constants"
import { dueLabel, fullDay } from "@/features/agenda/utils/format"
import type { TaskDto } from "../types"
import { TaskActionsMenu, type TaskRowActions } from "./TaskActionsMenu"
import { TaskStatusBadge } from "./TaskStatusBadge"

interface TaskListProps {
    items: TaskDto[]
    actions: TaskRowActions
    /** "Da equipe": coluna Responsável. */
    showResponsible: boolean
    hasMore: boolean
    isFetchingMore: boolean
    onLoadMore: () => void
}

const ROW_HEIGHT = 60
const GRID_BASE = "grid items-center gap-3 px-3"
const columns = (showResponsible: boolean) => ["2rem", "minmax(0,2.4fr)", "minmax(0,1.1fr)", ...(showResponsible ? ["minmax(0,1fr)"] : []), "minmax(0,0.9fr)", "2.5rem"].join(" ")
const TH = "text-left text-xs font-medium uppercase tracking-wider text-muted-foreground"

/** Botão redondo de Concluir (o mesmo efeito do item do menu), animado ao concluir. */
export function CompleteTaskButton({ task, onComplete }: { task: TaskDto; onComplete: (task: TaskDto) => void }) {
    const done = task.status === "concluida"
    const disabled = task.status === "concluida" || task.status === "cancelada"
    return (
        <button
            type="button"
            aria-label={done ? `${task.titulo} concluída` : `Concluir ${task.titulo}`}
            aria-pressed={done}
            disabled={disabled}
            onClick={(event) => {
                event.stopPropagation()
                onComplete(task)
            }}
            className={cn(
                "flex h-6 w-6 items-center justify-center rounded-full border-2 transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary",
                done ? "border-emerald-600 bg-emerald-600 text-white" : "border-muted-foreground/40 hover:border-primary hover:text-primary",
                disabled && !done && "opacity-40",
            )}
        >
            <motion.span initial={false} animate={{ scale: done ? 1 : 0, opacity: done ? 1 : 0 }} transition={{ duration: 0.18 }}>
                <Check className="h-3.5 w-3.5" aria-hidden />
            </motion.span>
        </button>
    )
}

function Row({ task, showResponsible, actions, today }: { task: TaskDto; showResponsible: boolean; actions: TaskRowActions; today: string }) {
    const pending = task.status === "aberta" || task.status === "atrasada"
    return (
        <div style={{ gridTemplateColumns: columns(showResponsible) }} className={cn(GRID_BASE, "h-full w-full border-b transition-colors hover:bg-muted/50")} data-testid="task-row">
            <CompleteTaskButton task={task} onComplete={actions.onComplete} />
            <div className="min-w-0">
                <span className={cn("block truncate text-sm font-medium", !pending && "text-muted-foreground line-through")}>{task.titulo}</span>
                <span className="block truncate text-xs text-muted-foreground">{task.clientNome}</span>
            </div>
            <span className={cn("min-w-0 truncate text-xs", task.status === "atrasada" && "font-semibold text-destructive")} title={fullDay(task.prazo)}>
                {pending ? dueLabel(task.prazo, today) : fullDay(task.prazo)}
            </span>
            {showResponsible && <span className="min-w-0 truncate text-xs">{task.responsavelNome ?? <span className="text-muted-foreground">Sem acesso</span>}</span>}
            <span className="min-w-0">
                <TaskStatusBadge status={task.status} />
            </span>
            <span className="flex justify-end">
                <TaskActionsMenu task={task} actions={actions} />
            </span>
        </div>
    )
}

/** Lista da tela Tarefas: rolagem infinita, virtualização acima de 50 e entrada/saída animadas. */
export function TaskList({ items, actions, showResponsible, hasMore, isFetchingMore, onLoadMore }: TaskListProps) {
    const today = brasiliaDay(new Date())
    return (
        <div className="overflow-x-auto">
            <div className="min-w-[640px]">
                <div style={{ gridTemplateColumns: columns(showResponsible) }} className={cn(GRID_BASE, "border-b py-3")}>
                    <span className="sr-only">Concluir</span>
                    <span className={TH}>Tarefa</span>
                    <span className={TH}>Prazo</span>
                    {showResponsible && <span className={TH}>Responsável</span>}
                    <span className={TH}>Status</span>
                    <span className="sr-only">Ações</span>
                </div>
                <InfiniteRowList
                    items={items}
                    getKey={(task) => task.id}
                    rowHeight={ROW_HEIGHT}
                    hasMore={hasMore}
                    isFetchingMore={isFetchingMore}
                    onLoadMore={onLoadMore}
                    loadingMoreText="Carregando mais tarefas..."
                    renderRow={(task) => <Row task={task} showResponsible={showResponsible} actions={actions} today={today} />}
                />
            </div>
        </div>
    )
}
