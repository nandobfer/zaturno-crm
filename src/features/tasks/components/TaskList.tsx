"use client"

import { useMemo } from "react"
import { motion } from "framer-motion"
import { Check } from "lucide-react"
import { InfiniteRowList } from "@/components/crm/infinite-row-list"
import { cn } from "@/lib/utils"
import { brasiliaDay } from "@/features/offers/constants"
import { dueLabel, fullDay } from "@/features/agenda/utils/format"
import type { TaskStatus } from "../constants"
import type { TaskDto } from "../types"
import { taskListRows } from "../utils/grouping"
import { TaskActionsMenu, type TaskRowActions } from "./TaskActionsMenu"
import { TaskGroupDivider } from "./TaskGroupDivider"
import { TaskStatusBadge } from "./TaskStatusBadge"

interface TaskListProps {
    items: TaskDto[]
    actions: TaskRowActions
    /** "Da equipe": coluna Responsável. */
    showResponsible: boolean
    /** Divisores por situação (Todas e Pendentes), com o total de cada grupo no filtro inteiro. */
    grouped: boolean
    grupos?: Record<TaskStatus, number>
    hasMore: boolean
    isFetchingMore: boolean
    onLoadMore: () => void
}

const ROW_HEIGHT = 60
const GRID_BASE = "grid items-center gap-3 px-3"
/**
 * Colunas por largura do contêiner (ZC-40): a que não cabe some, nada se sobrepõe. Abaixo de `@xl` some Status; na
 * equipe, abaixo de `@2xl` some Responsável. Cabeçalho e linhas usam a mesma grade.
 */
const GRID_COLUMNS = {
    own: "grid-cols-[2rem_minmax(0,2.4fr)_minmax(0,1.1fr)_2.5rem] @xl:grid-cols-[2rem_minmax(0,2.4fr)_minmax(0,1.1fr)_minmax(0,0.9fr)_2.5rem]",
    team: "grid-cols-[2rem_minmax(0,2.4fr)_minmax(0,1.1fr)_2.5rem] @xl:grid-cols-[2rem_minmax(0,2.4fr)_minmax(0,1.1fr)_minmax(0,0.9fr)_2.5rem] @2xl:grid-cols-[2rem_minmax(0,2.4fr)_minmax(0,1.1fr)_minmax(0,1fr)_minmax(0,0.9fr)_2.5rem]",
}
const STATUS_CELL = "hidden min-w-0 @xl:block"
const RESPONSIBLE_CELL = "hidden min-w-0 @2xl:block"
const TH = "text-left text-xs font-medium uppercase tracking-wider text-muted-foreground"

/**
 * Bolinha de conclusão: alterna sempre entre concluída e não concluída (ZC-40), com o check animado nos dois sentidos.
 * Só a tarefa cancelada fica desabilitada.
 */
export function CompleteTaskButton({ task, onComplete, onReopen }: { task: TaskDto; onComplete: (task: TaskDto) => void; onReopen: (task: TaskDto) => void }) {
    const done = task.status === "concluida"
    const disabled = task.status === "cancelada"
    return (
        <button
            type="button"
            aria-label={done ? `Marcar ${task.titulo} como não concluída` : `Concluir ${task.titulo}`}
            aria-pressed={done}
            disabled={disabled}
            onClick={(event) => {
                event.stopPropagation()
                if (done) onReopen(task)
                else onComplete(task)
            }}
            className={cn(
                "flex h-6 w-6 items-center justify-center rounded-full border-2 transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary",
                done ? "border-emerald-600 bg-emerald-600 text-white hover:border-emerald-700 hover:bg-emerald-700" : "border-muted-foreground/40 hover:border-primary hover:text-primary",
                disabled && "cursor-not-allowed opacity-40",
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
        <div className={cn(GRID_BASE, GRID_COLUMNS[showResponsible ? "team" : "own"], "h-15 w-full border-b transition-colors hover:bg-muted/50")} data-testid="task-row">
            <CompleteTaskButton task={task} onComplete={actions.onComplete} onReopen={actions.onReopen} />
            <div className="min-w-0">
                <span className={cn("block truncate text-sm font-medium", !pending && "text-muted-foreground line-through")}>{task.titulo}</span>
                <span className="block truncate text-xs text-muted-foreground">{task.clientNome}</span>
            </div>
            <span className={cn("min-w-0 truncate text-xs", task.status === "atrasada" && "font-semibold text-destructive")} title={fullDay(task.prazo)}>
                {pending ? dueLabel(task.prazo, today) : fullDay(task.prazo)}
            </span>
            {showResponsible && <span className={cn(RESPONSIBLE_CELL, "truncate text-xs")}>{task.responsavelNome ?? <span className="text-muted-foreground">Sem acesso</span>}</span>}
            <span className={STATUS_CELL}>
                <TaskStatusBadge status={task.status} />
            </span>
            <span className="flex justify-end">
                <TaskActionsMenu task={task} actions={actions} />
            </span>
        </div>
    )
}

/** Lista da tela Tarefas: grupos por situação com divisores, rolagem infinita, virtualização acima de 50 e entrada/saída animadas. */
export function TaskList({ items, actions, showResponsible, grouped, grupos, hasMore, isFetchingMore, onLoadMore }: TaskListProps) {
    const today = brasiliaDay(new Date())
    const rows = useMemo(() => taskListRows(items, grouped, grupos), [items, grouped, grupos])
    return (
        <div className="@container">
            {/* Concluir e Ações ficam em células reais: um `sr-only` solto sai da grade e empurra os títulos (ZC-40). */}
            <div className={cn(GRID_BASE, GRID_COLUMNS[showResponsible ? "team" : "own"], "border-b py-3")} data-testid="task-list-header">
                <span>
                    <span className="sr-only">Concluir</span>
                </span>
                <span className={TH}>Tarefa</span>
                <span className={TH}>Prazo</span>
                {showResponsible && <span className={cn(TH, RESPONSIBLE_CELL)}>Responsável</span>}
                <span className={cn(TH, STATUS_CELL)}>Status</span>
                <span>
                    <span className="sr-only">Ações</span>
                </span>
            </div>
            <InfiniteRowList
                items={rows}
                getKey={(row) => row.key}
                rowHeight={ROW_HEIGHT}
                variableHeight
                hasMore={hasMore}
                isFetchingMore={isFetchingMore}
                onLoadMore={onLoadMore}
                loadingMoreText="Carregando mais tarefas..."
                renderRow={(row) =>
                    row.kind === "divider" ? <TaskGroupDivider grupo={row.grupo} total={row.total} /> : <Row task={row.task} showResponsible={showResponsible} actions={actions} today={today} />
                }
            />
        </div>
    )
}
