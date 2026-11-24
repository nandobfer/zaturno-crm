"use client"

import { useMemo, useState } from "react"
import Link from "next/link"
import { AnimatePresence, motion } from "framer-motion"
import { ListChecks, Plus } from "lucide-react"
import { Button } from "@/components/ui/button"
import { Skeleton } from "@/components/ui/skeleton"
import { listItem } from "@/components/motion/presets"
import { cn } from "@/lib/utils"
import { brasiliaDay } from "@/features/offers/constants"
import { useAgendaAccess } from "@/features/agenda/hooks/useAgendaAccess"
import { dueLabel } from "@/features/agenda/utils/format"
import { useTaskActions } from "../../hooks/useTaskActions"
import { useTasks, useTasksRealtime, type TaskFilters } from "../../hooks/useTasks"
import { TaskActionsMenu } from "../TaskActionsMenu"
import { TaskFormDialog, type TaskPrefill } from "../TaskFormDialog"
import { CompleteTaskButton } from "../TaskList"
import { TaskStatusBadge } from "../TaskStatusBadge"

interface ClientTasksSectionProps {
    slug: string
    client: { id: string; nome: string }
    leadId: string | null
}

/** Bloco "Tarefas" da ficha do cliente (issue #89): as pendentes que a pessoa vê, Nova tarefa e "Ver todas". */
export function ClientTasksSection({ slug, client, leadId }: ClientTasksSectionProps) {
    const { canSeeTeam } = useAgendaAccess()
    const filters = useMemo<TaskFilters>(() => ({ visao: canSeeTeam ? "equipe" : "minha", situacao: "pendentes", busca: "", vendedor: [], cliente: client.id }), [canSeeTeam, client.id])
    const query = useTasks(filters)
    const { actions, dialogs } = useTaskActions({ withOpenClient: false })
    const [creating, setCreating] = useState<TaskPrefill | null>(null)
    useTasksRealtime()
    const items = query.data?.pages.flatMap((page) => page.items) ?? []
    const total = query.data?.pages[0]?.total ?? 0
    const today = brasiliaDay(new Date())
    const allHref = `/${slug}/tarefas?cliente=${client.id}&situacao=todas${filters.visao === "equipe" ? "&visao=equipe" : ""}`

    return (
        <section aria-labelledby="tarefas-cliente-title" className="space-y-3">
            <div className="flex items-center justify-between gap-2">
                <h3 id="tarefas-cliente-title" className="flex items-center gap-2 text-sm font-semibold">
                    <ListChecks className="h-4 w-4 text-primary" aria-hidden /> Tarefas
                    {total > 0 && <span className="text-xs font-normal text-muted-foreground">{total === 1 ? "1 pendente" : `${total} pendentes`}</span>}
                </h3>
                <Button type="button" size="sm" variant="outline" onClick={() => setCreating({ client, leadId })}>
                    <Plus className="mr-1 h-3.5 w-3.5" aria-hidden /> Nova tarefa
                </Button>
            </div>
            {query.isLoading ? (
                <Skeleton className="h-16 w-full" />
            ) : query.isError ? (
                <p className="text-sm text-muted-foreground">
                    Não foi possível carregar as tarefas.{" "}
                    <button type="button" className="underline" onClick={() => void query.refetch()}>
                        Tentar novamente
                    </button>
                </p>
            ) : items.length === 0 ? (
                <p className="text-sm text-muted-foreground">Nenhuma tarefa pendente.</p>
            ) : (
                <ul className="divide-y" aria-label="Tarefas do cliente">
                    <AnimatePresence initial={false}>
                        {items.slice(0, 5).map((task) => (
                            <motion.li key={task.id} layout="position" variants={listItem} initial="hidden" animate="visible" exit="exit" className="flex items-center gap-2 py-2">
                                <CompleteTaskButton task={task} onComplete={actions.onComplete} onReopen={actions.onReopen} />
                                <div className="min-w-0 flex-1">
                                    <p className={cn("truncate text-sm", task.status === "concluida" && "text-muted-foreground line-through")}>{task.titulo}</p>
                                    <p className={cn("truncate text-xs text-muted-foreground", task.status === "atrasada" && "font-semibold text-destructive")}>
                                        {dueLabel(task.prazo, today)}
                                        {filters.visao === "equipe" && task.responsavelNome ? ` · ${task.responsavelNome}` : ""}
                                    </p>
                                </div>
                                {task.status === "atrasada" && <TaskStatusBadge status="atrasada" />}
                                <TaskActionsMenu task={task} actions={actions} />
                            </motion.li>
                        ))}
                    </AnimatePresence>
                </ul>
            )}
            <Link href={allHref} className="inline-block text-xs font-medium text-primary hover:underline">
                Ver todas as tarefas do cliente
            </Link>
            <TaskFormDialog prefill={creating} onOpenChange={(open) => !open && setCreating(null)} />
            {dialogs}
        </section>
    )
}
