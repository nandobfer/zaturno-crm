"use client"

import { FileImage } from "lucide-react"
import { Lozenge } from "@/components/zaturno/lozenge"
import { Skeleton } from "@/components/zaturno/skeleton"
import { TEMPLATE_CATEGORY_LABEL } from "@/features/settings/utils/template-format"
import { useTemplatePreviewData } from "../../../hooks/useTemplatePreviewData"
import type { CampaignInput } from "../../../schemas"
import { sourceLabel, variableKeyLabel, type RecipientData } from "../../../utils/template-variables"
import { CampaignTemplatePreview } from "../whatsapp/CampaignTemplatePreview"
import { MissingNotice, SummaryRow } from "./SummaryParts"
import { CampaignNumberLabel } from "../../CampaignNumberLabel"

interface SummaryMessageProps {
    values: Pick<CampaignInput, "template" | "nome" | "offerId" | "whatsappNumberId">
    /** Cliente do público para a prévia "Com um cliente do público". */
    sample?: RecipientData | null
}

/** Mensagem: número de envio, prévia no WhatsApp (a mesma da etapa WhatsApp), template e origem das variáveis. */
export function SummaryMessage({ values, sample = null }: SummaryMessageProps) {
    const value = values.template ?? null
    const numberId = values.whatsappNumberId ?? null
    const { list, template, missing, fixed, businessName } = useTemplatePreviewData({ template: value, nome: values.nome, offerId: values.offerId, numberId }, Boolean(value))
    if (!value) return <MissingNotice>Nenhum template escolhido.</MissingNotice>
    const variables = Object.entries(value.variaveis ?? {}).sort(([a], [b]) => a.localeCompare(b, "pt-BR", { numeric: true }))

    return (
        <div className="grid items-start gap-6 xl:grid-cols-2">
            <dl className="min-w-0">
                <SummaryRow label="Número de envio">
                    <CampaignNumberLabel numberId={numberId} />
                </SummaryRow>
                <SummaryRow label="Template">
                    <span className="flex flex-wrap items-center gap-2">
                        <span className="font-mono text-sm">{value.nome}</span>
                        <Lozenge>{value.idioma}</Lozenge>
                        <Lozenge appearance="information">{TEMPLATE_CATEGORY_LABEL[value.categoria]}</Lozenge>
                    </span>
                    {missing && <span className="mt-1 block text-xs text-warning">Não está mais aprovado no número de envio: escolha outro template.</span>}
                </SummaryRow>
                <SummaryRow label="Variáveis">
                    {variables.length === 0 ? (
                        <span className="text-muted-foreground">Sem variáveis</span>
                    ) : (
                        <ul className="space-y-1">
                            {variables.map(([key, source]) => (
                                <li key={key} className="flex flex-wrap items-baseline gap-x-2">
                                    <span className="font-mono text-xs text-primary">{variableKeyLabel(key)}</span>
                                    <span>{sourceLabel(source)}</span>
                                </li>
                            ))}
                        </ul>
                    )}
                </SummaryRow>
                {value.midiaCabecalho && (
                    <SummaryRow label="Cabeçalho">
                        <span className="inline-flex items-center gap-1.5">
                            <FileImage className="h-4 w-4 text-muted-foreground" aria-hidden /> {value.midiaCabecalho.fileName}
                        </span>
                    </SummaryRow>
                )}
            </dl>
            {list.isLoading ? (
                <Skeleton shape="rect" className="h-56" />
            ) : template ? (
                <CampaignTemplatePreview template={template} value={value} fixed={fixed} sample={sample} businessName={businessName} mediaPreviewUrl={null} />
            ) : (
                <p className="rounded-lg border border-dashed px-4 py-8 text-center text-sm text-muted-foreground">Prévia indisponível: o template não está na lista de aprovados.</p>
            )}
        </div>
    )
}
