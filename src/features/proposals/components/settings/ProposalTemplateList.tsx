"use client"

import { format } from "date-fns"
import { ptBR } from "date-fns/locale"
import { AnimatePresence, motion } from "framer-motion"
import { LayoutTemplate, Lock } from "lucide-react"
import { StatusBadge } from "@/components/crm/status-badge"
import { listContainer, listItem } from "@/components/motion/presets"
import { cn } from "@/lib/utils"
import type { ProposalTemplateDto } from "../../types"

interface ProposalTemplateListProps {
    templates: ProposalTemplateDto[]
    selectedId: string | null
    onSelect: (template: ProposalTemplateDto) => void
}

/** Modelos de proposta (TEL-006): nome, filial ou "Todas as filiais", somente leitura e última alteração. */
export function ProposalTemplateList({ templates, selectedId, onSelect }: ProposalTemplateListProps) {
    return (
        <motion.ul variants={listContainer} initial="hidden" animate="visible" className="space-y-1.5" aria-label="Modelos de proposta">
            <AnimatePresence initial={false}>
                {templates.map((template) => (
                    <motion.li key={template.id} variants={listItem} exit="exit">
                        <button
                            type="button"
                            onClick={() => onSelect(template)}
                            aria-current={selectedId === template.id ? "true" : undefined}
                            className={cn(
                                "flex w-full items-start gap-2 rounded-lg border p-3 text-left text-sm transition-colors hover:bg-muted/50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring",
                                selectedId === template.id && "border-primary bg-primary/5",
                            )}
                        >
                            <LayoutTemplate className="mt-0.5 h-4 w-4 shrink-0 text-muted-foreground" aria-hidden />
                            <span className="min-w-0 flex-1 space-y-1">
                                <span className="block truncate font-medium">{template.nome}</span>
                                <span className="flex flex-wrap items-center gap-1">
                                    <StatusBadge tone={template.filialId ? "brand" : "neutral"}>{template.filialNome ?? "Todas as filiais"}</StatusBadge>
                                    {!template.editavel && (
                                        <StatusBadge tone="neutral">
                                            <Lock className="h-3 w-3" aria-hidden /> Somente leitura
                                        </StatusBadge>
                                    )}
                                </span>
                                {template.atualizadoEm && (
                                    <span className="block text-[11px] text-muted-foreground">
                                        Alterado em {format(new Date(template.atualizadoEm), "dd/MM/yyyy HH:mm", { locale: ptBR })}
                                        {template.atualizadoPor ? ` por ${template.atualizadoPor}` : ""}
                                    </span>
                                )}
                            </span>
                        </button>
                    </motion.li>
                ))}
            </AnimatePresence>
        </motion.ul>
    )
}
