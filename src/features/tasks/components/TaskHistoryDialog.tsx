"use client"

import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog"
import { HistoryList } from "@/features/agenda/components/HistoryList"
import { taskHistoryRows } from "../utils/history"
import type { TaskDto } from "../types"

/** Histórico da tarefa: criação, repasses, adiamentos, conclusão e cancelamento. */
export function TaskHistoryDialog({ task, onOpenChange }: { task: TaskDto | null; onOpenChange: (open: boolean) => void }) {
    return (
        <Dialog open={task !== null} onOpenChange={onOpenChange}>
            <DialogContent className="max-w-md">
                {task && (
                    <>
                        <DialogHeader>
                            <DialogTitle>Histórico da tarefa</DialogTitle>
                            <DialogDescription>
                                {task.titulo} · {task.clientNome}
                            </DialogDescription>
                        </DialogHeader>
                        <div className="max-h-[60vh] overflow-y-auto pr-1">
                            <HistoryList rows={taskHistoryRows(task.historico)} />
                        </div>
                    </>
                )}
            </DialogContent>
        </Dialog>
    )
}
