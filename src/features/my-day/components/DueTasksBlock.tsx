"use client"

import { useMemo } from "react"
import Link from "next/link"
import { AnimatePresence, motion } from "framer-motion"
import { CalendarClock, ListChecks } from "lucide-react"
import { Button } from "@/components/ui/button"
import { listItem } from "@/components/motion/presets"
import { cn } from "@/lib/utils"
import { useCompanySlug } from "@/features/companies/hooks/useCompanySlug"
import { dueLabel } from "@/features/agenda/utils/format"
import { useTaskActions } from "@/features/tasks/hooks/useTaskActions"
import { useTasks, type TaskListQuery } from "@/features/tasks/hooks/useTasks"
import { TaskActionsMenu } from "@/features/tasks/components/TaskActionsMenu"
import { CompleteTaskButton } from "@/features/tasks/components/TaskList"
import { TaskStatusBadge } from "@/features/tasks/components/TaskStatusBadge"
import { MyDayBlock } from "./MyDayBlock"

const QUERY: TaskListQuery = { visao: "minha", situacao: "ate_hoje", busca: "", vendedor: [], cliente: "" }

/**
 * "Tarefas até hoje" (issue #90): as que vencem hoje e as atrasadas, com Concluir e Adiar (as mesmas ações da
 * tela Tarefas, otimistas). Concluída, cancelada ou adiada para depois de hoje sai da lista com animação.
 */
export function DueTasksBlock({ today }: { today: string }) {
    const slug = useCompanySlug()
    const query = useTasks(QUERY)
    const { actions, dialogs } = useTaskActions()
    const items = useMemo(
        () => (query.data?.pages.flatMap((page) => page.items) ?? []).filter((task) => (task.status === "aberta" || task.status === "atrasada") && task.prazo <= today),
        [query.data, today],
    )
    const hidden = Math.max(0, (query.data?.pages[0]?.total ?? 0) - (query.data?.pages.reduce((sum, page) => sum + page.items.length, 0) ?? 0))
    const state = query.isLoading ? "loading" : query.isError ? "error" : items.length === 0 ? "empty" : "list"

    return (
        <>
            <MyDayBlock
                id="tarefas-ate-hoje"
                title="Tarefas até hoje"
                description="Vencendo hoje e atrasadas."
                icon={ListChecks}
                state={state}
                count={items.length + hidden}
                errorTitle="Não foi possível carregar as tarefas"
                onRetry={() => void query.refetch()}
                action={
                    <Link href={`/${slug}/tarefas`} className="text-xs font-medium text-primary hover:underline">
                        Ver todas as tarefas
                    </Link>
                }
            >
                <ul className="divide-y" aria-label="Tarefas até hoje">
                    <AnimatePresence initial={false}>
                        {items.map((task) => (
                            <motion.li key={task.id} layout="position" variants={listItem} initial="hidden" animate="visible" exit="exit" className="flex items-center gap-3 px-4 py-2.5" data-testid="my-day-task">
                                <CompleteTaskButton task={task} onComplete={actions.onComplete} onReopen={actions.onReopen} />
                                <div className="min-w-0 flex-1">
                                    <p className="truncate text-sm font-medium">{task.titulo}</p>
                                    <p className={cn("truncate text-xs text-muted-foreground", task.status === "atrasada" && "font-semibold text-destructive")}>
                                        {dueLabel(task.prazo, today)} · {task.clientNome}
                                    </p>
                                </div>
                                {task.status === "atrasada" && <TaskStatusBadge status="atrasada" />}
                                <Button type="button" size="sm" variant="ghost" className="h-8 shrink-0 px-2 text-xs" onClick={() => actions.onPostpone(task)} aria-label={`Adiar ${task.titulo}`}>
                                    <CalendarClock className="mr-1 h-3.5 w-3.5" aria-hidden /> Adiar
                                </Button>
                                <TaskActionsMenu task={task} actions={actions} />
                            </motion.li>
                        ))}
                    </AnimatePresence>
                </ul>
                {hidden > 0 && (
                    <p className="border-t px-4 py-2 text-xs text-muted-foreground">
                        E mais {hidden} {hidden === 1 ? "tarefa" : "tarefas"} na tela{" "}
                        <Link href={`/${slug}/tarefas`} className="font-medium text-primary hover:underline">
                            Tarefas
                        </Link>
                        .
                    </p>
                )}
            </MyDayBlock>
            {dialogs}
        </>
    )
}
