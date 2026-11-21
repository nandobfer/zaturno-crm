"use client"

import { useRef, useState } from "react"
import { AnimatePresence, motion } from "framer-motion"
import { Bold, Code2, Heading2, Italic, Link2, List, Quote, type LucideIcon } from "lucide-react"
import { IconButton } from "@/components/zaturno/button"
import { Tabs } from "@/components/zaturno/tabs"
import { TextArea } from "@/components/zaturno/textarea"
import { cn } from "@/lib/utils"
import { Markdown } from "./markdown"

interface ToolAction {
    icon: LucideIcon
    label: string
    apply: (selected: string) => { before: string; after: string; placeholder: string }
}

const TOOLS: ToolAction[] = [
    { icon: Bold, label: "Negrito", apply: (s) => ({ before: "**", after: "**", placeholder: s || "texto" }) },
    { icon: Italic, label: "Itálico", apply: (s) => ({ before: "_", after: "_", placeholder: s || "texto" }) },
    { icon: Heading2, label: "Título", apply: (s) => ({ before: "## ", after: "", placeholder: s || "Título" }) },
    { icon: Link2, label: "Link", apply: (s) => ({ before: "[", after: "](https://)", placeholder: s || "texto do link" }) },
    { icon: List, label: "Lista", apply: (s) => ({ before: "- ", after: "", placeholder: s || "item" }) },
    { icon: Quote, label: "Citação", apply: (s) => ({ before: "> ", after: "", placeholder: s || "citação" }) },
    { icon: Code2, label: "Código", apply: (s) => ({ before: "`", after: "`", placeholder: s || "código" }) },
]

interface MarkdownFieldProps {
    id: string
    label: string
    value: string
    onChange: (value: string) => void
    rows?: number
    placeholder?: string
    error?: string
    disabled?: boolean
    className?: string
}

/**
 * Campo de texto Markdown com barra de formatação e abas Escrever/Visualizar (cópia do Ciliar sem o envio de mídias,
 * com as peças do Design System; ZC-9). O rótulo é do próprio campo de texto.
 */
export function MarkdownField({ id, label, value, onChange, rows = 12, placeholder = "Markdown aceito", error, disabled, className }: MarkdownFieldProps) {
    const areaRef = useRef<HTMLTextAreaElement>(null)
    const [tab, setTab] = useState<"escrever" | "visualizar">("escrever")

    const apply = (tool: ToolAction) => {
        const el = areaRef.current
        if (!el) return
        const start = el.selectionStart
        const end = el.selectionEnd
        const { before, after, placeholder: ph } = tool.apply(value.slice(start, end))
        const body = value.slice(start, end) || ph
        onChange(value.slice(0, start) + before + body + after + value.slice(end))
        requestAnimationFrame(() => {
            el.focus()
            const caret = start + before.length + body.length
            el.setSelectionRange(caret, caret)
        })
    }

    return (
        <div className={cn("flex flex-col gap-100", className)}>
            <Tabs
                label={`Escrever ou visualizar: ${label}`}
                fullWidth
                value={tab}
                onValueChange={(next) => setTab(next as typeof tab)}
                items={[
                    { value: "escrever", label: "Escrever", icon: "pencil" },
                    { value: "visualizar", label: "Visualizar", icon: "eye" },
                ]}
            />
            <AnimatePresence mode="wait" initial={false}>
                <motion.div key={tab} initial={{ opacity: 0, y: 4 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, y: -4 }} transition={{ duration: 0.15 }}>
                    {tab === "escrever" ? (
                        <div className="flex flex-col gap-100">
                            <div className="flex flex-wrap gap-050" role="toolbar" aria-label={`Formatação: ${label}`}>
                                {TOOLS.map((tool) => (
                                    <IconButton
                                        key={tool.label}
                                        type="button"
                                        size="sm"
                                        appearance="subtle"
                                        icon={tool.icon}
                                        label={tool.label}
                                        disabled={disabled}
                                        onMouseDown={(event) => event.preventDefault()}
                                        onClick={() => apply(tool)}
                                    />
                                ))}
                            </div>
                            <TextArea ref={areaRef} id={id} label={label} rows={rows} placeholder={placeholder} value={value} disabled={disabled} error={error} onChange={(event) => onChange(event.target.value)} />
                        </div>
                    ) : (
                        <div className="rounded-100 border border-default bg-surface-sunken p-200" aria-label={`Prévia: ${label}`}>
                            {value.trim() ? <Markdown>{value}</Markdown> : <p className="text-body text-subtle">Nada para visualizar ainda.</p>}
                        </div>
                    )}
                </motion.div>
            </AnimatePresence>
        </div>
    )
}
