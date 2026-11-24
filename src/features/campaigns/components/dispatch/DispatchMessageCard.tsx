"use client"

import { MessageSquareText } from "lucide-react"
import { Skeleton } from "@/components/zaturno/skeleton"
import { useTemplatePreviewData } from "../../hooks/useTemplatePreviewData"
import type { CampaignDetailDto } from "../../types"
import { CampaignTemplatePreview } from "../wizard/whatsapp/CampaignTemplatePreview"
import { CampaignNumberLabel } from "../CampaignNumberLabel"

/**
 * Mensagem da campanha: a mesma prévia do WhatsApp das etapas (variáveis do destinatário como
 * "[origem]"). Template fora da lista de aprovados → o texto enviado registrado no disparo.
 */
export function DispatchMessageCard({ campaign }: { campaign: CampaignDetailDto }) {
    const value = campaign.input.template
    const numberId = campaign.input.whatsappNumberId ?? null
    const { list, template, fixed, businessName } = useTemplatePreviewData({ template: value, nome: campaign.input.nome, offerId: campaign.input.offerId, numberId }, Boolean(value))
    return (
        <section className="space-y-3 rounded-md border p-4" aria-label="Mensagem enviada">
            <h3 className="flex items-center gap-1.5 text-sm font-semibold">
                <MessageSquareText className="h-4 w-4" aria-hidden /> Mensagem
                {campaign.templateEnviado && <span className="font-mono text-xs font-normal text-muted-foreground">{campaign.templateEnviado}</span>}
            </h3>
            <p className="text-xs text-muted-foreground">
                Número de envio: <CampaignNumberLabel numberId={numberId} />
            </p>
            {value && list.isLoading ? (
                <Skeleton shape="rect" className="h-56" />
            ) : value && template ? (
                <CampaignTemplatePreview template={template} value={value} fixed={fixed} sample={null} businessName={businessName} mediaPreviewUrl={null} showModes={false} />
            ) : campaign.textoEnviado ? (
                <p className="whitespace-pre-wrap rounded-md bg-muted/40 p-3 text-sm">{campaign.textoEnviado}</p>
            ) : (
                <p className="text-sm text-muted-foreground">Prévia indisponível.</p>
            )}
        </section>
    )
}
