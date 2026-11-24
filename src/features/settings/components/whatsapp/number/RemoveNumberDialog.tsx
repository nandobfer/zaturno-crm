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
import type { WhatsAppNumberDto } from "@/features/whatsapp/numbers/types"

interface RemoveNumberDialogProps {
    /** Número a remover (`null` = fechado). */
    number: WhatsAppNumberDto | null
    onCancel: () => void
    onConfirm: (number: WhatsAppNumberDto) => void
}

/** Confirmação da remoção de um número: ele deixa de enviar e receber, e os envios pendentes das campanhas dele falham. */
export function RemoveNumberDialog({ number, onCancel, onConfirm }: RemoveNumberDialogProps) {
    return (
        <AlertDialog open={number !== null} onOpenChange={(value) => !value && onCancel()}>
            <AlertDialogContent>
                <AlertDialogHeader>
                    <AlertDialogTitle>Remover o número?</AlertDialogTitle>
                    <AlertDialogDescription asChild>
                        <div className="space-y-2 text-sm text-muted-foreground">
                            <p>
                                &quot;{number?.titulo ?? ""}&quot; deixa de enviar e receber mensagens pelo CRM e as credenciais guardadas são apagadas. As conversas dele
                                continuam visíveis, sem resposta. Para voltar a usá-lo, cadastre-o de novo.
                            </p>
                            <p className="flex items-start gap-1.5 rounded-md border border-amber-300 bg-amber-50 px-2.5 py-2 text-xs text-amber-900 dark:border-amber-700 dark:bg-amber-950 dark:text-amber-100">
                                <AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0" aria-hidden />
                                Envios ainda pendentes das campanhas deste número vão falhar como &quot;número removido&quot;.
                            </p>
                        </div>
                    </AlertDialogDescription>
                </AlertDialogHeader>
                <AlertDialogFooter>
                    <AlertDialogCancel>Cancelar</AlertDialogCancel>
                    <AlertDialogAction className="bg-destructive text-destructive-foreground hover:bg-destructive/90" onClick={() => number && onConfirm(number)}>
                        Remover número
                    </AlertDialogAction>
                </AlertDialogFooter>
            </AlertDialogContent>
        </AlertDialog>
    )
}
