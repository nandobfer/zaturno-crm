"use client"

import { useState } from "react"
import { AnimatePresence, motion } from "framer-motion"
import { AlertTriangle } from "lucide-react"
import { DEFAULT_TEMPLATE_FILTERS } from "@/features/settings/components/whatsapp/templates/TemplateFilters"
import { TemplateList } from "@/features/settings/components/whatsapp/templates/TemplateList"
import { CONVERSATION_CATALOG } from "@/features/whatsapp/template-mapping/catalogs"
import { TemplateMappingPreview } from "@/features/whatsapp/template-mapping/components/TemplateMappingPreview"
import { TemplateVariablesForm } from "@/features/whatsapp/template-mapping/components/TemplateVariablesForm"
import { useNewConversationTemplate } from "../../hooks/useNewConversationData"
import type { useNewConversationFlow } from "../../hooks/useNewConversationFlow"
import { useUploadConversationHeaderMedia } from "../../hooks/useSendTemplate"
import { renderConversationText, resolveConversationSource } from "../../utils/conversation-template-mapping"

interface TemplateStepProps {
    flow: ReturnType<typeof useNewConversationFlow>
    data: ReturnType<typeof useNewConversationTemplate>
    disabled: boolean
}

/**
 * Etapa 3: o mapa de templates da campanha (etapa WhatsApp) com o catálogo da conversa — lista de
 * aprovados com filtros (escolhido = só ele, clicar de novo desfaz), origem de cada variável com o
 * valor real deste contato, arquivo do cabeçalho e a prévia como chega no WhatsApp.
 */
export function TemplateStep({ flow, data, disabled }: TemplateStepProps) {
    const { draft, contact, numberId } = flow.state
    const { list, template, recipient, missing, businessName } = data
    const [filters, setFilters] = useState(DEFAULT_TEMPLATE_FILTERS)
    const [mediaPreviewUrl, setMediaPreviewUrl] = useState<string | null>(null)
    const upload = useUploadConversationHeaderMedia(contact?.id ?? "", numberId)

    return (
        <div className="space-y-6">
            <AnimatePresence initial={false}>
                {missing && draft && (
                    <motion.p
                        key="missing"
                        initial={{ opacity: 0, height: 0 }}
                        animate={{ opacity: 1, height: "auto" }}
                        exit={{ opacity: 0, height: 0 }}
                        role="alert"
                        className="flex items-start gap-2 overflow-hidden rounded-md border border-[var(--crm-border-warning)] bg-warning p-3 text-sm text-warning"
                    >
                        <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" aria-hidden />
                        O template “{draft.templateName}” não está mais aprovado no número de envio. Escolha outro template.
                    </motion.p>
                )}
            </AnimatePresence>

            <TemplateList
                data={list.data}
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
                aria-label="Templates aprovados"
                empty={{ description: "Nenhum template aprovado pela Meta neste número." }}
                mode={{
                    kind: "select",
                    selectedId: draft?.templateId ?? null,
                    disabled,
                    onSelect: (picked) => {
                        setMediaPreviewUrl(null)
                        flow.selectTemplate(picked.templateId === draft?.templateId ? null : picked)
                    },
                }}
            />

            <AnimatePresence mode="wait" initial={false}>
                {template && draft && recipient && (
                    <motion.div
                        key={template.templateId}
                        initial={{ opacity: 0, y: 8 }}
                        animate={{ opacity: 1, y: 0 }}
                        exit={{ opacity: 0, y: -8 }}
                        transition={{ duration: 0.2 }}
                        className="grid items-start gap-6 border-t pt-6 lg:grid-cols-2"
                    >
                        <TemplateVariablesForm
                            template={template}
                            catalog={CONVERSATION_CATALOG}
                            variaveis={draft.variaveis}
                            onVariableChange={flow.setVariable}
                            resolve={(source) => resolveConversationSource(source, recipient)}
                            headerMedia={{
                                value: draft.midiaCabecalho,
                                onChange: (_media, uploaded) => {
                                    flow.setMedia({ storageKey: uploaded.storageKey, fileName: uploaded.fileName, mimeType: uploaded.mimeType, fileSize: uploaded.fileSize })
                                    setMediaPreviewUrl(uploaded.previewUrl)
                                },
                                upload,
                                hint: "É o arquivo que o contato recebe no cabeçalho.",
                                "aria-label": "Arquivo do cabeçalho da mensagem",
                            }}
                            noVariablesText="Este template não tem variáveis: a mensagem sai como está."
                            disabled={disabled}
                        />
                        <TemplateMappingPreview
                            template={template}
                            render={(text, kind) => renderConversationText(text, kind, draft, recipient)}
                            headerMedia={draft.midiaCabecalho}
                            mediaPreviewUrl={mediaPreviewUrl}
                            businessName={businessName}
                        />
                    </motion.div>
                )}
            </AnimatePresence>
        </div>
    )
}
