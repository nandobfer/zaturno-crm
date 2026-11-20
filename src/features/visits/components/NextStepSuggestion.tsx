"use client"

import { CalendarPlus, ListTodo, Loader2, Sparkles } from "lucide-react"
import { Button } from "@/components/ui/button"
import { fullDay, hourLabel } from "@/features/agenda/utils/format"
import type { NextStepSuggestion as Suggestion } from "../utils/next-step"

interface NextStepSuggestionProps {
    suggestion: Suggestion
    clientNome: string
    canCreate: boolean
    pending: boolean
    onConfirm: () => void
    onAdjust: () => void
    onDiscard: () => void
}

export function nextStepText(suggestion: Suggestion, clientNome: string): string {
    return suggestion.tipo === "visita"
        ? `Visita em ${clientNome} no dia ${fullDay(suggestion.data)}, às ${hourLabel(suggestion.inicio)}.`
        : `Tarefa "${suggestion.titulo}" com prazo em ${fullDay(suggestion.prazo)}.`
}

/** Próximo passo sugerido depois do check-out (issue #51): o vendedor confirma, ajusta ou descarta. */
export function NextStepSuggestion({ suggestion, clientNome, canCreate, pending, onConfirm, onAdjust, onDiscard }: NextStepSuggestionProps) {
    const Icon = suggestion.tipo === "visita" ? CalendarPlus : ListTodo
    return (
        <div className="space-y-4" data-testid="next-step">
            <div className="flex items-start gap-3 rounded-md border bg-primary/5 p-4">
                <Sparkles className="mt-0.5 h-4 w-4 shrink-0 text-primary" aria-hidden />
                <div className="min-w-0 space-y-1">
                    <p className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">Próximo passo sugerido · {suggestion.motivo}</p>
                    <p className="flex items-center gap-2 text-sm font-medium">
                        <Icon className="h-4 w-4 shrink-0" aria-hidden />
                        {nextStepText(suggestion, clientNome)}
                    </p>
                </div>
            </div>
            {!canCreate && <p className="text-xs text-muted-foreground">Você não tem acesso às Tarefas e Agenda para criar o próximo passo.</p>}
            <div className="flex flex-wrap justify-end gap-2">
                <Button type="button" variant="ghost" onClick={onDiscard}>
                    Descartar
                </Button>
                {canCreate && (
                    <>
                        <Button type="button" variant="outline" onClick={onAdjust} disabled={pending}>
                            Ajustar
                        </Button>
                        <Button type="button" onClick={onConfirm} disabled={pending}>
                            {pending && <Loader2 className="mr-2 h-4 w-4 animate-spin" aria-hidden />}
                            Confirmar
                        </Button>
                    </>
                )}
            </div>
        </div>
    )
}
