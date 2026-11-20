"use client"

import type { ReactNode } from "react"
import { Loader2, Save, Undo2 } from "lucide-react"
import { Button } from "@/components/ui/button"
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card"

interface SectionShellProps {
    title: string
    description: ReactNode
    /** Ações da seção (ex.: "Sugerir", selo da IA), à direita na linha do título. */
    action?: ReactNode
    dirty?: boolean
    pending?: boolean
    readOnly?: boolean
    onUndo?: () => void
    /** Sem `onSave`, a seção não tem rodapé (grava cada item na hora). */
    onSave?: () => void
    children: ReactNode
}

/** Card de uma seção da configuração do agente, com ação no cabeçalho e Desfazer/Salvar no rodapé. */
export function SectionShell({ title, description, action, dirty = false, pending = false, readOnly, onUndo, onSave, children }: SectionShellProps) {
    return (
        <Card>
            <CardHeader className="flex flex-row flex-wrap items-start justify-between gap-2 space-y-0">
                <div className="min-w-0 flex-1 space-y-1.5">
                    <CardTitle className="text-base">{title}</CardTitle>
                    <CardDescription>{description}</CardDescription>
                </div>
                {action && (
                    <div data-section-action="" className="flex shrink-0 flex-wrap items-center justify-end gap-2">
                        {action}
                    </div>
                )}
            </CardHeader>
            <CardContent className="space-y-4">
                {children}
                {!readOnly && onSave && (
                    <div className="flex flex-wrap justify-end gap-2 border-t pt-4">
                        <Button type="button" variant="outline" className="gap-1.5" disabled={!dirty || pending} onClick={() => onUndo?.()}>
                            <Undo2 className="h-4 w-4" aria-hidden /> Desfazer
                        </Button>
                        <Button type="button" className="gap-1.5" disabled={!dirty || pending} onClick={onSave}>
                            {pending ? <Loader2 className="h-4 w-4 animate-spin" aria-hidden /> : <Save className="h-4 w-4" aria-hidden />}
                            Salvar
                        </Button>
                    </div>
                )}
            </CardContent>
        </Card>
    )
}

/** Linha de liga/desliga com título e descrição (mesmo desenho dos switches do formulário de campo). */
export function SwitchRow({ id, label, description, control }: { id: string; label: string; description: string; control: ReactNode }) {
    return (
        <div className="flex items-center justify-between gap-3 rounded-md border p-3">
            <label htmlFor={id} className="cursor-pointer">
                <span className="block text-sm font-medium">{label}</span>
                <span className="block text-xs text-muted-foreground">{description}</span>
            </label>
            {control}
        </div>
    )
}
