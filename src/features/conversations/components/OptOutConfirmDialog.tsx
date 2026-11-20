"use client"

import { Loader2 } from "lucide-react"
import {
    AlertDialog,
    AlertDialogCancel,
    AlertDialogContent,
    AlertDialogDescription,
    AlertDialogFooter,
    AlertDialogHeader,
    AlertDialogTitle,
} from "@/components/ui/alert-dialog"
import { Button } from "@/components/ui/button"

interface OptOutConfirmDialogProps {
    open: boolean
    onOpenChange: (open: boolean) => void
    name: string
    pending: boolean
    onConfirm: () => void
}

/** Confirmação explícita do opt-out manual (ação crítica: bloqueia envios e move o lead). */
export function OptOutConfirmDialog({ open, onOpenChange, name, pending, onConfirm }: OptOutConfirmDialogProps) {
    return (
        <AlertDialog open={open} onOpenChange={onOpenChange}>
            <AlertDialogContent>
                <AlertDialogHeader>
                    <AlertDialogTitle>Registrar opt-out de {name}?</AlertDialogTitle>
                    <AlertDialogDescription>
                        O cliente deixará de receber mensagens e campanhas, e o lead será movido para Opt-out. A ação fica registrada na auditoria.
                    </AlertDialogDescription>
                </AlertDialogHeader>
                <AlertDialogFooter>
                    <AlertDialogCancel disabled={pending}>Cancelar</AlertDialogCancel>
                    <Button variant="destructive" onClick={onConfirm} disabled={pending}>
                        {pending && <Loader2 className="animate-spin" aria-hidden />} Confirmar opt-out
                    </Button>
                </AlertDialogFooter>
            </AlertDialogContent>
        </AlertDialog>
    )
}
