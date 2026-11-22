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
import type { PersonalApiTokenDto } from "@/features/mcp/types"

/** Confirmação explícita de revogar: o agente que usa o token perde o acesso na hora. */
export function RevokePersonalTokenDialog({ token, onCancel, onConfirm }: { token: PersonalApiTokenDto | null; onCancel: () => void; onConfirm: (token: PersonalApiTokenDto) => void }) {
    return (
        <AlertDialog open={token !== null} onOpenChange={(open) => !open && onCancel()}>
            <AlertDialogContent>
                <AlertDialogHeader>
                    <AlertDialogTitle>Revogar o token “{token?.nome}”?</AlertDialogTitle>
                    <AlertDialogDescription>O agente que usa este token perde o acesso na hora. Não dá para desfazer: para voltar, gere um token novo.</AlertDialogDescription>
                </AlertDialogHeader>
                <AlertDialogFooter>
                    <AlertDialogCancel>Cancelar</AlertDialogCancel>
                    <AlertDialogAction onClick={() => token && onConfirm(token)}>Revogar</AlertDialogAction>
                </AlertDialogFooter>
            </AlertDialogContent>
        </AlertDialog>
    )
}
