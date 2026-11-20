"use client"

import { useState } from "react"
import { UserRound } from "lucide-react"
import { OptionTabs } from "@/components/crm/option-tabs"
import type { WhatsAppTemplateDto } from "@/features/settings/types"
import { TemplateMappingPreview } from "@/features/whatsapp/template-mapping/components/TemplateMappingPreview"
import { renderWithSources, type CampaignTemplateValue, type FixedData, type RecipientData } from "../../../utils/template-variables"

type PreviewMode = "origens" | "cliente"
const MODES = [
    { value: "origens", label: "Origens" },
    { value: "cliente", label: "Com um cliente do público" },
] as const

interface CampaignTemplatePreviewProps {
    template: WhatsAppTemplateDto
    value: CampaignTemplateValue
    fixed: FixedData
    sample: RecipientData | null
    businessName: string
    /** URL local do arquivo recém-enviado (prévia de imagem/vídeo). */
    mediaPreviewUrl: string | null
    /** Mostra a escolha "Origens" × "Com um cliente do público" (padrão). Desligado: só a prévia com as origens. */
    showModes?: boolean
}

/** Prévia no WhatsApp: variáveis como "[origem]" ou preenchidas com um cliente real do público. */
export function CampaignTemplatePreview({ template, value, fixed, sample, businessName, mediaPreviewUrl, showModes = true }: CampaignTemplatePreviewProps) {
    const [mode, setMode] = useState<PreviewMode>("origens")
    const recipient = mode === "cliente" ? sample : null
    const preview = (
        <TemplateMappingPreview
            template={template}
            render={(text, kind) => renderWithSources(text, kind, value, fixed, recipient)}
            headerMedia={value.midiaCabecalho ?? null}
            mediaPreviewUrl={mediaPreviewUrl}
            businessName={businessName}
        />
    )

    if (!showModes) return preview

    return (
        <div className="space-y-2">
            <OptionTabs options={MODES.map((option) => ({ ...option, disabled: option.value === "cliente" && !sample }))} value={mode} onChange={setMode} aria-label="Modo da prévia" />
            {mode === "cliente" && sample && (
                <p className="flex items-center gap-1.5 text-xs text-muted-foreground">
                    <UserRound className="h-3.5 w-3.5" aria-hidden /> {sample.cliente.razaoSocial}
                    {sample.contato.nome && ` · ${sample.contato.nome}`}
                </p>
            )}
            {!sample && <p className="text-xs text-muted-foreground">Sem clientes no público para mostrar um exemplo real.</p>}
            {preview}
        </div>
    )
}
