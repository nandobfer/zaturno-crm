"use client"

import { useState } from "react"
import { AnimatePresence, motion } from "framer-motion"
import { useFormContext, useWatch } from "react-hook-form"
import { AlertTriangle } from "lucide-react"
import { DEFAULT_TEMPLATE_FILTERS } from "@/features/settings/components/whatsapp/templates/TemplateFilters"
import { TemplateList } from "@/features/settings/components/whatsapp/templates/TemplateList"
import type { WhatsAppTemplateDto } from "@/features/settings/types"
import { useCompanySlug } from "@/features/companies/hooks/useCompanySlug"
import { CAMPAIGN_CATALOG } from "@/features/whatsapp/template-mapping/catalogs"
import { TemplateVariablesForm } from "@/features/whatsapp/template-mapping/components/TemplateVariablesForm"
import { headerMediaHref, useUploadCampaignHeaderMedia } from "../../hooks/useCampaignTemplates"
import { useTemplatePreviewData } from "../../hooks/useTemplatePreviewData"
import type { CampaignData, CampaignInput } from "../../schemas"
import type { AudienceSampleDto } from "../../types"
import type { CampaignTemplateValue } from "../../utils/template-variables"
import { CampaignTemplatePreview } from "./whatsapp/CampaignTemplatePreview"
import { FieldMessage, INVALID_RING } from "@/components/crm/field"
import { cn } from "@/lib/utils"
import { issueFor, type WizardIssue } from "../../utils/wizard-issues"

interface WhatsAppStepProps {
    readOnly: boolean
    /** Cliente de exemplo do público (prévia "Com um cliente do público"). */
    sample: AudienceSampleDto | null
    /** Pendências da etapa (marcadas depois que a pessoa sai dela). */
    issues?: readonly WizardIssue[]
}

const toValue = (template: WhatsAppTemplateDto): CampaignTemplateValue => ({
    templateId: template.templateId,
    nome: template.name,
    idioma: template.language,
    categoria: template.category === "UTILITY" ? "UTILITY" : "MARKETING",
    variaveis: {},
    midiaCabecalho: null,
})

/**
 * Etapa 3: template APROVADO do número de envio da empresa (o de Configurações › WhatsApp,
 * resolvido no servidor; sem escolha de conta/número aqui), origem de cada variável e arquivo do
 * cabeçalho de mídia. Com um template escolhido, a lista mostra só ele.
 */
export function WhatsAppStep({ readOnly, sample, issues = [] }: WhatsAppStepProps) {
    const { control, setValue } = useFormContext<CampaignInput, unknown, CampaignData>()
    const [value, nome, offerId] = useWatch({ control, name: ["template", "nome", "offerId"] })
    const { list, template, missing, fixed, businessName } = useTemplatePreviewData({ template: value, nome, offerId })
    const [filters, setFilters] = useState(DEFAULT_TEMPLATE_FILTERS)
    const [mediaPreviewUrl, setMediaPreviewUrl] = useState<string | null>(null)
    const slug = useCompanySlug()
    const upload = useUploadCampaignHeaderMedia()
    const set = (next: CampaignTemplateValue | null) => setValue("template", next, { shouldDirty: true, shouldValidate: true })
    // "Template indisponível" já tem o aviso âmbar abaixo; as demais pendências ficam junto da lista.
    const templateError = missing ? undefined : issueFor(issues, "template")

    return (
        <div className="space-y-6">
            <AnimatePresence initial={false}>
                {missing && value && (
                    <motion.p
                        key="missing"
                        initial={{ opacity: 0, height: 0 }}
                        animate={{ opacity: 1, height: "auto" }}
                        exit={{ opacity: 0, height: 0 }}
                        role="alert"
                        className="flex items-start gap-2 overflow-hidden rounded-md border border-[color-mix(in_oklab,var(--sp-text-warning)_35%,transparent)] bg-warning p-3 text-sm text-warning"
                    >
                        <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" aria-hidden />
                        O template “{value.nome}” não está mais aprovado no número de envio. Escolha outro template.
                    </motion.p>
                )}
            </AnimatePresence>

            <div data-field="template" data-invalid={templateError ? "true" : undefined} className={cn("space-y-3 rounded-md", templateError && INVALID_RING)}>
            <FieldMessage message={templateError} />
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
                empty={{ description: "Nenhum template aprovado neste número. Crie e aprove templates em Configurações › WhatsApp." }}
                mode={{
                    kind: "select",
                    selectedId: value?.templateId ?? null,
                    disabled: readOnly,
                    // Clicar no escolhido desfaz a escolha (e descarta o mapeamento); a lista completa volta.
                    onSelect: (picked) => {
                        setMediaPreviewUrl(null)
                        set(picked.templateId === value?.templateId ? null : toValue(picked))
                    },
                }}
            />
            </div>

            <AnimatePresence mode="wait" initial={false}>
                {template && value && (
                    <motion.div
                        key={template.templateId}
                        initial={{ opacity: 0, y: 8 }}
                        animate={{ opacity: 1, y: 0 }}
                        exit={{ opacity: 0, y: -8 }}
                        transition={{ duration: 0.2 }}
                        className="grid items-start gap-6 border-t pt-6 xl:grid-cols-2"
                    >
                        <TemplateVariablesForm
                            template={template}
                            catalog={CAMPAIGN_CATALOG}
                            variaveis={value.variaveis}
                            onVariableChange={(key, source) => set({ ...value, variaveis: { ...(value.variaveis ?? {}), [key]: source } })}
                            headerMedia={{
                                value: value.midiaCabecalho ?? null,
                                onChange: (midiaCabecalho, uploaded) => {
                                    set({ ...value, midiaCabecalho })
                                    setMediaPreviewUrl(uploaded.previewUrl)
                                },
                                upload,
                                href: (storageKey) => headerMediaHref(slug, storageKey),
                                hint: "É o arquivo que cada cliente recebe no cabeçalho.",
                                "aria-label": "Arquivo do cabeçalho da campanha",
                            }}
                            noVariablesText="Este template não tem variáveis: todos os clientes recebem o mesmo texto."
                            disabled={readOnly}
                        />
                        <CampaignTemplatePreview template={template} value={value} fixed={fixed} sample={sample} businessName={businessName} mediaPreviewUrl={mediaPreviewUrl} />
                    </motion.div>
                )}
            </AnimatePresence>
        </div>
    )
}
