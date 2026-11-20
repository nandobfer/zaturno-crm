"use client"

import { useMemo, useState } from "react"
import { AnimatePresence, motion } from "framer-motion"
import { Info, MessageSquareText } from "lucide-react"
import { DEFAULT_TEMPLATE_FILTERS } from "@/features/settings/components/whatsapp/templates/TemplateFilters"
import { TemplateList } from "@/features/settings/components/whatsapp/templates/TemplateList"
import type { CampaignTemplateListDto } from "@/features/campaigns/types"
import type { WhatsAppTemplateDto } from "@/features/settings/types"
import { mediaHeaderFormat, renderMapped, sourceFieldLabel, type SourceCatalog, type VariableSource } from "../utils/variables"
import { TemplateMappingPreview } from "./TemplateMappingPreview"
import { TemplateVariablesForm } from "./TemplateVariablesForm"

export interface NotificationTemplateValue<T extends string> {
    templateId: string
    variaveis: Record<string, VariableSource<T>>
}

interface NotificationTemplateSectionProps<T extends string> {
    id: string
    value: { templateId: string; variaveis: Record<string, unknown> } | null
    onChange: (value: NotificationTemplateValue<T> | null) => void
    /** Nome do template gravado (para quem só vê). */
    savedName: string | null
    canEdit: boolean
    businessName: string
    list: { data?: CampaignTemplateListDto; isLoading: boolean; isError: boolean; error: unknown; refetch: () => unknown }
    catalog: SourceCatalog<T>
    resolve: (source: VariableSource<T>) => string | null
    /** Rótulo acessível da lista de templates. */
    listLabel: string
    /** Explicação com e sem template escolhido. */
    hint: { withTemplate: string; withoutTemplate: string }
}

/**
 * Template de um aviso automático ao vendedor para quem está fora da janela de 24 h (Resumo matinal, lembrete
 * da visita esquecida): o mapa de templates da campanha com o catálogo do aviso e a prévia com um exemplo. Só
 * templates sem mídia no cabeçalho.
 */
export function NotificationTemplateSection<T extends string>({ id, value, onChange, savedName, canEdit, businessName, list, catalog, resolve, listLabel, hint }: NotificationTemplateSectionProps<T>) {
    const [filters, setFilters] = useState(DEFAULT_TEMPLATE_FILTERS)
    const data = useMemo(() => (list.data ? { ...list.data, templates: list.data.templates.filter((template) => !mediaHeaderFormat(template)) } : undefined), [list.data])
    const template: WhatsAppTemplateDto | undefined = value ? data?.templates.find((item) => item.templateId === value.templateId) : undefined
    const variaveis = (value?.variaveis ?? {}) as Record<string, VariableSource<T>>

    return (
        <section className="space-y-3" aria-labelledby={`${id}-title`}>
            <h3 id={`${id}-title`} className="flex items-center gap-2 text-xs font-semibold">
                <MessageSquareText className="h-4 w-4 text-primary" aria-hidden /> Template (fora da janela de 24 h)
            </h3>
            <p className="flex items-start gap-2 text-xs text-muted-foreground">
                <Info className="mt-0.5 h-3.5 w-3.5 shrink-0" aria-hidden />
                {value ? hint.withTemplate : hint.withoutTemplate}
            </p>
            {!canEdit ? (
                <p className="text-sm">{savedName ? <strong>{savedName}</strong> : "Nenhum template escolhido."}</p>
            ) : (
                <>
                    <TemplateList
                        data={data}
                        isLoading={list.isLoading}
                        isError={list.isError}
                        error={list.error}
                        onRetry={() => void list.refetch()}
                        filters={filters}
                        onFiltersChange={setFilters}
                        onClearFilters={() => setFilters(DEFAULT_TEMPLATE_FILTERS)}
                        showStatusFilter={false}
                        onlySelected
                        showSync={false}
                        aria-label={listLabel}
                        empty={{ description: "Nenhum template aprovado sem mídia no cabeçalho neste número. Crie e aprove um em Configurações › WhatsApp." }}
                        mode={{ kind: "select", selectedId: value?.templateId ?? null, onSelect: (picked) => onChange(picked.templateId === value?.templateId ? null : { templateId: picked.templateId, variaveis: {} }) }}
                    />
                    <AnimatePresence mode="wait" initial={false}>
                        {template && value && (
                            <motion.div key={template.templateId} initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, y: -8 }} transition={{ duration: 0.2 }} className="grid items-start gap-6 border-t pt-4 lg:grid-cols-2">
                                <TemplateVariablesForm
                                    template={template}
                                    catalog={catalog}
                                    variaveis={variaveis}
                                    onVariableChange={(key, source) => onChange({ templateId: value.templateId, variaveis: { ...variaveis, [key]: source } })}
                                    resolve={resolve}
                                    noVariablesText="Este template não tem variáveis: a mensagem sai como está."
                                />
                                <TemplateMappingPreview
                                    template={template}
                                    render={(text, kind) => renderMapped(text, kind, variaveis, resolve, (source) => sourceFieldLabel(catalog, source))}
                                    headerMedia={null}
                                    mediaPreviewUrl={null}
                                    businessName={businessName}
                                />
                            </motion.div>
                        )}
                    </AnimatePresence>
                </>
            )}
        </section>
    )
}
