"use client"

import type { ReactNode } from "react"
import { AnimatePresence, motion } from "framer-motion"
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

export const UNSAVED_CHANGES_TITLE = "Descartar as alterações?"
export const UNSAVED_CHANGES_DESCRIPTION = "O que você preencheu será perdido."

export interface UnsavedChangesDialogProps {
    open: boolean
    /** "Continuar editando": fecha o aviso e mantém a pessoa na tela. */
    onContinue: () => void
    /** "Descartar": desfaz as alterações e segue. */
    onDiscard: () => void
    /** Sem `onSave`, o aviso tem só "Descartar" e "Continuar editando". */
    onSave?: () => void
    /** Ex.: "Salvar e continuar", "Salvar rascunho e sair". */
    saveLabel?: string
    saving?: boolean
    saveDisabled?: boolean
    /** Conteúdo acima dos botões (ex.: nome da campanha exigido para o rascunho). */
    children?: ReactNode
}

/**
 * Aviso único de alterações não salvas (mesmo título e texto em todas as telas). Enquanto salva,
 * nada fecha o aviso.
 */
export function UnsavedChangesDialog({ open, onContinue, onDiscard, onSave, saveLabel = "Salvar e continuar", saving = false, saveDisabled = false, children }: UnsavedChangesDialogProps) {
    return (
        <AlertDialog open={open} onOpenChange={(next) => !next && !saving && onContinue()}>
            <AlertDialogContent>
                <AlertDialogHeader>
                    <AlertDialogTitle>{UNSAVED_CHANGES_TITLE}</AlertDialogTitle>
                    <AlertDialogDescription>{UNSAVED_CHANGES_DESCRIPTION}</AlertDialogDescription>
                </AlertDialogHeader>
                <AnimatePresence initial={false}>
                    {children && (
                        <motion.div key="extra" initial={{ opacity: 0, height: 0 }} animate={{ opacity: 1, height: "auto" }} exit={{ opacity: 0, height: 0 }} transition={{ duration: 0.18 }}>
                            {children}
                        </motion.div>
                    )}
                </AnimatePresence>
                <AlertDialogFooter className="gap-2 sm:space-x-0">
                    <AlertDialogCancel disabled={saving}>Continuar editando</AlertDialogCancel>
                    <Button type="button" variant={onSave ? "outline" : "destructive"} className={onSave ? "text-destructive hover:text-destructive" : undefined} onClick={onDiscard} disabled={saving}>
                        Descartar
                    </Button>
                    {onSave && (
                        <Button type="button" onClick={onSave} disabled={saving || saveDisabled}>
                            {saving && <Loader2 className="animate-spin" aria-hidden />} {saveLabel}
                        </Button>
                    )}
                </AlertDialogFooter>
            </AlertDialogContent>
        </AlertDialog>
    )
}
