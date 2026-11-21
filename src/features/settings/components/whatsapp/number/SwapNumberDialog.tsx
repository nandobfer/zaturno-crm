"use client"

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

interface SwapNumberDialogProps {
    open: boolean
    pending: boolean
    onCancel: () => void
    onConfirm: () => void
}

/** Confirmação da troca de número (outro Phone number ID ou outra WABA), pedida pelo servidor (409). */
export function SwapNumberDialog({ open, pending, onCancel, onConfirm }: SwapNumberDialogProps) {
    return (
        <AlertDialog open={open} onOpenChange={(value) => !value && onCancel()}>
            <AlertDialogContent>
                <AlertDialogHeader>
                    <AlertDialogTitle>Trocar o número da empresa?</AlertDialogTitle>
                    <AlertDialogDescription>
                        Os próximos envios sairão do novo número. Só as mensagens recebidas pelo novo número entram no Atendimento: as conversas antigas
                        continuam aqui, mas respostas enviadas ao número anterior deixam de chegar.
                    </AlertDialogDescription>
                </AlertDialogHeader>
                <AlertDialogFooter>
                    <AlertDialogCancel>Cancelar</AlertDialogCancel>
                    <AlertDialogAction onClick={onConfirm} disabled={pending}>
                        Trocar número
                    </AlertDialogAction>
                </AlertDialogFooter>
            </AlertDialogContent>
        </AlertDialog>
    )
}
