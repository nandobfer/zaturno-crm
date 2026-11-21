"use client"

import { useRef, type KeyboardEvent } from "react"
import { Bold, Braces, Code, Italic, List, ListOrdered, SquareCode, Strikethrough, TextQuote, type LucideIcon } from "lucide-react"
import { Textarea } from "@/components/ui/textarea"
import { cn } from "@/lib/utils"
import { insertText, toggleLinePrefix, toggleWrap, type LinePrefix, type TextEdit, type WrapMarker } from "../../../utils/text-formatting"

type Action = { label: string; shortcut?: string; icon: LucideIcon } & ({ wrap: WrapMarker } | { prefix: LinePrefix })

const ACTIONS: Action[][] = [
    [
        { label: "Negrito", shortcut: "Ctrl+B", icon: Bold, wrap: "*" },
        { label: "Itálico", shortcut: "Ctrl+I", icon: Italic, wrap: "_" },
        { label: "Tachado", shortcut: "Ctrl+Shift+X", icon: Strikethrough, wrap: "~" },
    ],
    [
        { label: "Código", shortcut: "Ctrl+E", icon: Code, wrap: "`" },
        { label: "Monoespaçado", icon: SquareCode, wrap: "```" },
    ],
    [
        { label: "Citação", icon: TextQuote, prefix: "quote" },
        { label: "Lista", icon: List, prefix: "bullet" },
        { label: "Lista numerada", icon: ListOrdered, prefix: "numbered" },
    ],
]

const SHORTCUTS: Record<string, WrapMarker> = { b: "*", i: "_", e: "`" }

interface FormattedTextareaProps {
    id: string
    value: string
    onChange: (value: string) => void
    /** Texto inserido pelo botão "Variável" (ex.: `{{3}}`); sem ele o botão some. */
    nextVariable?: () => string
    placeholder?: string
    invalid?: boolean
    disabled?: boolean
    describedBy?: string
    rows?: number
}

/**
 * Caixa de texto com a barra de formatação do WhatsApp: cada botão marca a seleção (ou insere o
 * par de marcadores no cursor) e devolve o foco com a seleção ajustada. Atalhos: Ctrl/⌘+B, I, E e
 * Ctrl/⌘+Shift+X.
 */
export function FormattedTextarea({ id, value, onChange, nextVariable, placeholder, invalid, disabled, describedBy, rows = 7 }: FormattedTextareaProps) {
    const ref = useRef<HTMLTextAreaElement>(null)

    const apply = (edit: (value: string, start: number, end: number) => TextEdit) => {
        const el = ref.current
        if (!el || disabled) return
        const result = edit(el.value, el.selectionStart, el.selectionEnd)
        onChange(result.value)
        requestAnimationFrame(() => {
            el.focus()
            el.setSelectionRange(result.selectionStart, result.selectionEnd)
        })
    }
    const run = (action: Action) =>
        apply((text, start, end) => ("wrap" in action ? toggleWrap(text, start, end, action.wrap) : toggleLinePrefix(text, start, end, action.prefix)))

    const onKeyDown = (event: KeyboardEvent<HTMLTextAreaElement>) => {
        if (!(event.ctrlKey || event.metaKey)) return
        const key = event.key.toLowerCase()
        const marker = event.shiftKey ? (key === "x" ? "~" : undefined) : SHORTCUTS[key]
        if (!marker) return
        event.preventDefault()
        apply((text, start, end) => toggleWrap(text, start, end, marker))
    }

    const button = (label: string, Icon: LucideIcon, onClick: () => void, shortcut?: string) => (
        <button
            key={label}
            type="button"
            onMouseDown={(event) => event.preventDefault()}
            onClick={onClick}
            disabled={disabled}
            aria-label={label}
            title={shortcut ? `${label} (${shortcut})` : label}
            className="inline-flex h-7 w-7 items-center justify-center rounded text-muted-foreground transition-colors hover:bg-background hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring disabled:opacity-50"
        >
            <Icon className="h-3.5 w-3.5" aria-hidden />
        </button>
    )

    return (
        <div className={cn("overflow-hidden rounded-md border bg-background focus-within:ring-2 focus-within:ring-ring", invalid && "border-destructive")}>
            <div role="toolbar" aria-label="Formatação do texto" aria-controls={id} className="flex flex-wrap items-center gap-0.5 border-b bg-muted/60 px-1.5 py-1">
                {ACTIONS.map((group, index) => (
                    <div key={index} className="flex items-center gap-0.5 border-r pr-1 last:border-r-0">
                        {group.map((action) => button(action.label, action.icon, () => run(action), action.shortcut))}
                    </div>
                ))}
                {nextVariable && (
                    <button
                        type="button"
                        onMouseDown={(event) => event.preventDefault()}
                        onClick={() => apply((text, start, end) => insertText(text, start, end, nextVariable()))}
                        disabled={disabled}
                        className="ml-auto inline-flex h-7 items-center gap-1 rounded px-2 text-xs font-medium text-primary transition-colors hover:bg-background disabled:opacity-50"
                    >
                        <Braces className="h-3.5 w-3.5" aria-hidden /> Variável
                    </button>
                )}
            </div>
            <Textarea
                ref={ref}
                id={id}
                value={value}
                rows={rows}
                placeholder={placeholder}
                disabled={disabled}
                aria-invalid={invalid || undefined}
                aria-describedby={describedBy}
                onKeyDown={onKeyDown}
                onChange={(event) => onChange(event.target.value)}
                className="min-h-32 resize-y rounded-none border-0 shadow-none focus-visible:ring-0"
            />
        </div>
    )
}
