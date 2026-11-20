"use client"

import { ConfirmDialog } from "@/components/zaturno/confirm-dialog"
import { useResetProgress } from "../../hooks/useStudentMutations"

interface ResetProgressDialogProps {
    open: boolean
    onOpenChange: (open: boolean) => void
}

/** Confirmação de "Recomeçar progresso": apaga só o progresso dos cursos liberados agora e não dá para desfazer. */
export function ResetProgressDialog({ open, onOpenChange }: ResetProgressDialogProps) {
    const reset = useResetProgress()
    return (
        <ConfirmDialog
            open={open}
            onOpenChange={onOpenChange}
            title="Recomeçar seu progresso?"
            description="Todas as aulas voltam para Não iniciada. Não dá para desfazer."
            confirmLabel="Recomeçar"
            cancelLabel="Cancelar"
            appearance="danger"
            errorMessage="Não foi possível recomeçar o progresso. Tente novamente."
            onConfirm={async () => {
                await reset.mutateAsync()
            }}
        />
    )
}
