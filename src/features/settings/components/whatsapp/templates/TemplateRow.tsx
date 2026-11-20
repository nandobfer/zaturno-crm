"use client"

import { forwardRef, type ReactNode } from "react"
import { AnimatePresence, motion } from "framer-motion"
import { Check, Eye, Lock, Pencil, Trash2 } from "lucide-react"
import { cn } from "@/lib/utils"
import { stripWhatsAppFormatting } from "@/features/whatsapp/utils/whatsapp-markdown"
import type { WhatsAppTemplateDto } from "../../../types"
import { LOCK_REASON_TEXT, QUALITY_TONE, TEMPLATE_CATEGORY_LABEL } from "../../../utils/template-format"
import { IconAction } from "@/components/crm/icon-action"
import { TemplateStatusBadge } from "./TemplateStatusBadge"

/** Gerenciar (Configurações: editar/ver e excluir) ou selecionar (campanha: a linha inteira escolhe; clicar de novo desfaz). */
export type TemplateRowMode =
    | { kind: "manage"; canManage: boolean; onOpen: (template: WhatsAppTemplateDto) => void; onDelete: (template: WhatsAppTemplateDto) => void }
    | { kind: "select"; selectedId: string | null; onSelect: (template: WhatsAppTemplateDto) => void; disabled?: boolean }

interface TemplateRowProps {
    template: WhatsAppTemplateDto
    mode: TemplateRowMode
}

const NO_PERMISSION = "Seu perfil não pode alterar templates."

function RowContent({ template, showReadOnly }: { template: WhatsAppTemplateDto; showReadOnly: boolean }) {
    const quality = template.qualityScore ? QUALITY_TONE[template.qualityScore] : null
    const lockText = template.lockReason ? LOCK_REASON_TEXT[template.lockReason] : null
    return (
        <div className="min-w-0 flex-1 space-y-1">
            <div className="flex flex-wrap items-center gap-1.5">
                {quality && <span className={`h-2 w-2 shrink-0 rounded-full ${quality.className}`} title={quality.label} aria-label={quality.label} />}
                <span className="truncate font-mono text-[13px] font-medium">{template.name}</span>
                <TemplateStatusBadge status={template.status} />
                <span className="rounded-full bg-muted px-2 py-0.5 text-[11px] leading-none text-muted-foreground">{TEMPLATE_CATEGORY_LABEL[template.category]}</span>
                {showReadOnly && (
                    <span className="inline-flex items-center gap-1 text-[11px] text-muted-foreground" title={lockText ?? undefined}>
                        <Lock className="h-3 w-3" aria-hidden /> Somente leitura
                    </span>
                )}
            </div>
            <p className="line-clamp-2 text-left text-xs text-muted-foreground">{stripWhatsAppFormatting(template.body.text)}</p>
            {template.status === "REJECTED" && template.rejectedReason && <p className="text-xs text-destructive">Motivo da Meta: {template.rejectedReason}</p>}
        </div>
    )
}

const rowMotion = { initial: { opacity: 0, y: 6 }, animate: { opacity: 1, y: 0 }, exit: { opacity: 0, x: -12 }, transition: { duration: 0.18 } } as const

/** Linha da lista de templates: nome, categoria, status/qualidade e início do corpo. */
export const TemplateRow = forwardRef<HTMLLIElement, TemplateRowProps>(function TemplateRow({ template, mode }, ref) {
    if (mode.kind === "select") {
        const selected = mode.selectedId === template.templateId
        return (
            <motion.li ref={ref} {...rowMotion} data-testid="template-row">
                <button
                    type="button"
                    aria-pressed={selected}
                    aria-label={template.name}
                    title={selected ? "Clique para trocar de template" : undefined}
                    disabled={mode.disabled}
                    onClick={() => mode.onSelect(template)}
                    className={cn(
                        "flex w-full items-start gap-3 border-l-2 px-3 py-2.5 text-left transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring disabled:cursor-not-allowed disabled:opacity-60",
                        selected ? "border-l-primary bg-primary/5" : "border-l-transparent hover:bg-muted/50",
                    )}
                >
                    <RowContent template={template} showReadOnly={false} />
                    <span className={cn("mt-0.5 flex h-5 w-5 shrink-0 items-center justify-center rounded-full border", selected ? "border-primary bg-primary text-primary-foreground" : "border-input")} aria-hidden>
                        <AnimatePresence initial={false}>
                            {selected && (
                                <motion.span key="check" initial={{ scale: 0 }} animate={{ scale: 1 }} exit={{ scale: 0 }} transition={{ duration: 0.15 }} className="flex">
                                    <Check className="h-3 w-3" />
                                </motion.span>
                            )}
                        </AnimatePresence>
                    </span>
                </button>
            </motion.li>
        )
    }

    const editable = mode.canManage && template.canEdit
    const lockText = template.lockReason ? LOCK_REASON_TEXT[template.lockReason] : null
    const deleteBlocked = !mode.canManage ? NO_PERMISSION : !template.canDelete ? lockText : null
    const readOnly = template.lockReason === "external" || template.lockReason === "other_company"
    const actions: ReactNode = (
        <div className="flex shrink-0 items-center gap-0.5">
            {editable ? (
                <IconAction icon={Pencil} label="Editar template" onClick={() => mode.onOpen(template)} />
            ) : (
                <IconAction icon={Eye} label="Visualizar template" onClick={() => mode.onOpen(template)} />
            )}
            <IconAction icon={Trash2} label="Excluir template" tone="danger" disabledReason={deleteBlocked} onClick={() => mode.onDelete(template)} />
        </div>
    )

    return (
        <motion.li ref={ref} {...rowMotion} className="flex items-start gap-3 px-3 py-2.5" data-testid="template-row">
            <RowContent template={template} showReadOnly={readOnly} />
            {actions}
        </motion.li>
    )
})
