"use client"

import { WhatsAppNotConfiguredNotice } from "@/features/whatsapp/components/WhatsAppNotConfiguredNotice"
import { useMemo, useState } from "react"
import Fuse from "fuse.js"
import { motion, useReducedMotion } from "framer-motion"
import { AlertCircle, FileText, RotateCcw, Search } from "lucide-react"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { OptionTabs } from "@/components/crm/option-tabs"
import { Skeleton } from "@/components/ui/skeleton"
import { cn } from "@/lib/utils"
import type { SendableTemplateDto } from "../../types"

const CATEGORY_LABEL = { MARKETING: "Marketing", UTILITY: "Utilidade", AUTHENTICATION: "Autenticação" } as const
type CategoryFilter = "todas" | "MARKETING" | "UTILITY"

interface TemplateListProps {
    templates: SendableTemplateDto[] | undefined
    isLoading: boolean
    error: string | null
    /** Empresa sem número de WhatsApp: mostra o aviso "não configurado" no lugar do erro. */
    notConfigured?: boolean
    onRetry: () => void
    onSelect: (template: SendableTemplateDto) => void
}

/** Etapa 1: templates aprovados, com busca tolerante e filtro por categoria. */
export function TemplateList({ templates, isLoading, error, notConfigured = false, onRetry, onSelect }: TemplateListProps) {
    const reduceMotion = useReducedMotion()
    const [search, setSearch] = useState("")
    const [category, setCategory] = useState<CategoryFilter>("todas")
    const fuse = useMemo(() => new Fuse(templates ?? [], { keys: ["name", "body"], threshold: 0.35, ignoreLocation: true }), [templates])
    const visible = (search.trim() ? fuse.search(search.trim()).map((result) => result.item) : (templates ?? [])).filter((template) => category === "todas" || template.category === category)

    if (notConfigured) return <WhatsAppNotConfiguredNotice />
    if (isLoading) return <div className="space-y-2">{[0, 1, 2].map((index) => <Skeleton key={index} className="h-16 w-full" />)}</div>
    if (error)
        return (
            <div className="flex flex-col items-center gap-2 py-8 text-center text-sm text-muted-foreground" role="alert">
                <AlertCircle className="h-6 w-6 text-destructive" aria-hidden />
                {error}
                <Button type="button" variant="outline" size="sm" onClick={onRetry}>
                    <RotateCcw aria-hidden /> Tentar novamente
                </Button>
            </div>
        )
    if (!templates?.length)
        return (
            <div className="flex flex-col items-center gap-2 py-8 text-center text-sm text-muted-foreground">
                <FileText className="h-6 w-6" aria-hidden />
                Nenhum template aprovado pela Meta neste número.
            </div>
        )

    return (
        <div className="space-y-3">
            <div className="relative">
                <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" aria-hidden />
                <Input value={search} onChange={(event) => setSearch(event.target.value)} placeholder="Buscar template" aria-label="Buscar template" className="pl-9" />
            </div>
            <OptionTabs
                options={[
                    { value: "todas", label: "Todas" },
                    { value: "MARKETING", label: "Marketing" },
                    { value: "UTILITY", label: "Utilidade" },
                ]}
                value={category}
                onChange={setCategory}
                aria-label="Categoria"
                className="w-full"
            />
            <ul className="max-h-[50vh] space-y-1.5 overflow-y-auto" aria-label="Templates aprovados">
                {visible.map((template, index) => (
                    <motion.li key={template.templateId} initial={{ opacity: 0, y: reduceMotion ? 0 : 6 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.15, delay: Math.min(index, 8) * 0.02 }}>
                        <button
                            type="button"
                            disabled={!template.suportado}
                            onClick={() => onSelect(template)}
                            title={template.motivo ?? undefined}
                            className={cn("w-full rounded-lg border border-border px-3 py-2 text-left transition-colors", template.suportado ? "hover:bg-muted" : "cursor-not-allowed opacity-60")}
                        >
                            <span className="flex items-center justify-between gap-2">
                                <span className="truncate text-sm font-medium">{template.name}</span>
                                <span className="shrink-0 rounded-full bg-muted px-2 py-0.5 text-[10px] font-semibold text-muted-foreground">
                                    {template.suportado ? CATEGORY_LABEL[template.category] : "Não enviado pelo atendimento"}
                                </span>
                            </span>
                            <span className="mt-0.5 line-clamp-2 block text-xs text-muted-foreground">{template.body}</span>
                        </button>
                    </motion.li>
                ))}
                {visible.length === 0 && <li className="py-6 text-center text-sm text-muted-foreground">Nenhum template encontrado.</li>}
            </ul>
        </div>
    )
}
