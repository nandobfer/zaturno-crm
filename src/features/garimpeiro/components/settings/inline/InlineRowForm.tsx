"use client"

import { useEffect, useRef, type FormEvent, type ReactNode } from "react"
import { motion, useReducedMotion } from "framer-motion"
import { Button } from "@/components/zaturno/button"
import { cn } from "@/lib/utils"
import { useInlineShortcuts } from "./useInlineShortcuts"

interface InlineRowFormProps {
    /** Ícone e rótulo do cabeçalho ("Novo critério", "Editando motivo"). */
    icon?: ReactNode
    title?: string
    /** Orientação curta ao lado do rótulo. */
    hint?: ReactNode
    /** Conteúdo à esquerda do corpo (ex.: o número do critério na lista). */
    leading?: ReactNode
    children: ReactNode
    onSubmit: () => void
    onCancel: () => void
    pending: boolean
    /** Válido e diferente do original. */
    canSubmit: boolean
    submitLabel?: string
    /** Liga o formulário ao item real que nasce ao salvar (consolidação animada). */
    layoutId?: string
    className?: string
}

/**
 * Casco do formulário inline das listas do Agente Garimpeiro (ZC-52): critérios e motivos são criados e editados no
 * lugar do item, sem modal. Cuida da moldura em edição, do rodapé (Salvar/Cancelar), dos atalhos (Ctrl/Cmd+Enter,
 * Esc), do foco no primeiro campo e da animação de entrada e de consolidação no item real (`layoutId`).
 */
export function InlineRowForm({ icon, title, hint, leading, children, onSubmit, onCancel, pending, canSubmit, submitLabel = "Salvar", layoutId, className }: InlineRowFormProps) {
    const ref = useRef<HTMLFormElement>(null)
    const reduced = useReducedMotion()
    const onKeyDown = useInlineShortcuts({ onSubmit, onCancel, canSubmit: canSubmit && !pending })

    useEffect(() => {
        ref.current?.querySelector<HTMLElement>("input:not([type=hidden]), textarea")?.focus()
    }, [])

    const submit = (event: FormEvent) => {
        event.preventDefault()
        if (canSubmit && !pending) onSubmit()
    }

    return (
        <motion.form
            ref={ref}
            layout={reduced ? false : "position"}
            layoutId={layoutId}
            initial={reduced ? false : { opacity: 0, scale: 0.98 }}
            animate={{ opacity: 1, scale: 1 }}
            exit={reduced ? undefined : { opacity: 0, scale: 0.98 }}
            transition={{ duration: 0.2, ease: "easeOut" }}
            noValidate
            onSubmit={submit}
            onKeyDown={onKeyDown}
            aria-label={title}
            className={cn("space-y-3 rounded-md border border-brand bg-surface-raised p-3 shadow ring-4 ring-primary/10", className)}
            data-testid="inline-row-form"
        >
            {(title || hint) && (
                <div className="flex flex-wrap items-center gap-2">
                    {icon && <span className="flex size-6 items-center justify-center rounded-md bg-selected text-brand [&_svg]:size-4">{icon}</span>}
                    {title && <p className="text-sm font-semibold">{title}</p>}
                    {hint && <p className="text-xs text-subtle">{hint}</p>}
                </div>
            )}
            <div className="flex items-start gap-2">
                {leading}
                <div className="min-w-0 flex-1">{children}</div>
            </div>
            <div className="flex flex-wrap items-center justify-end gap-2 border-t pt-3">
                <span className="mr-auto hidden text-xs text-subtle sm:inline">
                    <kbd className="rounded border bg-surface px-1 font-sans">Ctrl</kbd>+<kbd className="rounded border bg-surface px-1 font-sans">Enter</kbd> salva · <kbd className="rounded border bg-surface px-1 font-sans">Esc</kbd> cancela
                </span>
                <Button type="button" size="sm" appearance="subtle" onClick={onCancel}>
                    Cancelar
                </Button>
                <Button type="submit" size="sm" appearance="primary" isLoading={pending} disabled={!canSubmit}>
                    {submitLabel}
                </Button>
            </div>
        </motion.form>
    )
}
