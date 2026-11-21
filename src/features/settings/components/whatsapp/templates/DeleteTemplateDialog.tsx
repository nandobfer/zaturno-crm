"use client"

import { AlertTriangle } from "lucide-react"
import {
    AlertDialog,
    AlertDialogAction,
    AlertDialogCancel,
    AlertDialogContent,
    AlertDialogDescription,
    AlertDialogFooter,
    AlertDialogHeader,
    AlertDialogTitle,
} from "@/components/ui/alert-dialog"
import type { WhatsAppTemplateDto } from "../../../types"

interface DeleteTemplateDialogProps {
    template: WhatsAppTemplateDto | null
    onCancel: () => void
    onConfirm: (template: WhatsAppTemplateDto) => void
}

/** Confirmação da exclusão: avisa que a Meta bloqueia o mesmo nome por 30 dias. */
export function DeleteTemplateDialog({ template, onCancel, onConfirm }: DeleteTemplateDialogProps) {
    return (
        <AlertDialog open={template !== null} onOpenChange={(open) => !open && onCancel()}>
            <AlertDialogContent>
                <AlertDialogHeader>
                    <AlertDialogTitle>Excluir o template?</AlertDialogTitle>
                    <AlertDialogDescription asChild>
                        <div className="space-y-2 text-sm text-muted-foreground">
                            <p>
                                O template <span className="font-mono font-medium text-foreground">{template?.name}</span> será excluído na Meta e deixa de
                                poder ser enviado.
                            </p>
                            <p className="flex items-start gap-1.5 rounded-md border border-amber-300 bg-amber-50 px-2.5 py-2 text-xs text-amber-900 dark:border-amber-700 dark:bg-amber-950 dark:text-amber-100">
                                <AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0" aria-hidden />
                                A Meta não permite criar outro template com este nome pelos próximos 30 dias.
                            </p>
                        </div>
                    </AlertDialogDescription>
                </AlertDialogHeader>
                <AlertDialogFooter>
                    <AlertDialogCancel>Cancelar</AlertDialogCancel>
                    <AlertDialogAction
                        className="bg-destructive text-destructive-foreground hover:bg-destructive/90"
                        onClick={() => {
                            if (template) onConfirm(template)
                        }}
                    >
                        Excluir template
                    </AlertDialogAction>
                </AlertDialogFooter>
            </AlertDialogContent>
        </AlertDialog>
    )
}
