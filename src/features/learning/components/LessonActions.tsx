"use client"

import { useState } from "react"
import { toast } from "sonner"
import { ActionMenu, type ActionMenuItem } from "@/components/zaturno/action-menu"
import { ConfirmDialog } from "@/components/zaturno/confirm-dialog"
import { apiErrorMessage } from "@/lib/api"
import { useLessonMutations } from "../hooks/useLearningMutations"
import type { LessonDto } from "../types"
import { canDeleteItem } from "../utils/rules"
import { DeleteBlockedDialog } from "./DeleteBlockedDialog"

interface LessonActionsProps {
    slug: string
    lesson: LessonDto
    /** A aula deixou de existir (excluída): fecha o painel. */
    onDeleted: () => void
}

type Dialog = "archive" | "delete" | "blocked" | null

/** Menu "Mais ações da aula": voltar para rascunho, arquivar/restaurar e excluir (com as regras de progresso). */
export function LessonActions({ slug, lesson, onDeleted }: LessonActionsProps) {
    const { action, remove } = useLessonMutations(slug)
    const [dialog, setDialog] = useState<Dialog>(null)
    const hasProgress = lesson.pessoasComProgresso > 0

    async function run(kind: "unpublish" | "archive" | "restore", message: string) {
        try {
            await action.mutateAsync({ id: lesson.id, action: kind })
            toast.success(message)
        } catch (error) {
            toast.error(apiErrorMessage(error, "Não foi possível concluir a ação."))
        }
    }

    const items: ActionMenuItem[] = [
        ...(lesson.status === "publicada" ? [{ label: "Voltar para rascunho", icon: "undo-2" as const, onSelect: () => void run("unpublish", "Aula voltou para rascunho.") }] : []),
        lesson.status === "arquivada"
            ? { label: "Restaurar", icon: "archive-restore" as const, onSelect: () => void run("restore", "Aula restaurada como rascunho.") }
            : { label: "Arquivar", icon: "folder" as const, onSelect: () => setDialog("archive") },
        { type: "separator" },
        { label: "Excluir", icon: "trash-2" as const, isDanger: true, onSelect: () => setDialog(canDeleteItem(lesson.status, hasProgress) ? "delete" : "blocked") },
    ]

    return (
        <>
            <ActionMenu items={items} label="Mais ações da aula" align="start" />
            <ConfirmDialog
                open={dialog === "archive"}
                onOpenChange={(open) => !open && setDialog(null)}
                title="Arquivar aula?"
                description="A aula sai do curso no Aprender. O progresso das pessoas fica guardado e volta se ela for publicada de novo."
                confirmLabel="Arquivar"
                appearance="primary"
                onConfirm={async () => {
                    await action.mutateAsync({ id: lesson.id, action: "archive" })
                    toast.success("Aula arquivada.")
                }}
            />
            <ConfirmDialog
                open={dialog === "delete"}
                onOpenChange={(open) => !open && setDialog(null)}
                title="Excluir aula?"
                description={`"${lesson.titulo || "Aula sem título"}" e o vídeo dela serão excluídos. Não dá para desfazer.`}
                confirmLabel="Excluir"
                onConfirm={async () => {
                    await remove.mutateAsync(lesson.id)
                    toast.success("Aula excluída.")
                    onDeleted()
                }}
            />
            <DeleteBlockedDialog
                open={dialog === "blocked"}
                onOpenChange={(open) => !open && setDialog(null)}
                title="Não dá para excluir esta aula"
                description="Esta aula já tem pessoas com progresso. Arquive em vez de excluir."
                archiveLabel={lesson.status === "arquivada" ? undefined : "Arquivar aula"}
                onArchive={() => run("archive", "Aula arquivada.")}
            />
        </>
    )
}
