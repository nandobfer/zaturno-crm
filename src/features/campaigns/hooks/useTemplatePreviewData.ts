"use client"

import { format } from "date-fns"
import { ptBR } from "date-fns/locale"
import { useCompanySlug } from "@/features/companies/hooks/useCompanySlug"
import { useOffer } from "@/features/offers/hooks/useOffers"
import { useCurrentUser } from "@/features/users/hooks/useCurrentUser"
import type { CampaignTemplateValue, FixedData } from "../utils/template-variables"
import { useCampaignTemplates } from "./useCampaignTemplates"

interface TemplatePreviewSource {
    template: CampaignTemplateValue | null | undefined
    nome: string | undefined
    offerId: string | null | undefined
    /** Número de envio da campanha (ZC-37): os templates são os da WABA dele. */
    numberId: string | null | undefined
}

/**
 * Dados da prévia do template da campanha, iguais na etapa WhatsApp e no resumo: lista de
 * templates aprovados do número de envio, o template escolhido, os dados fixos (campanha, oferta,
 * empresa) e o nome do número. `missing` = template escolhido que não está mais aprovado.
 */
export function useTemplatePreviewData({ template: value, nome, offerId, numberId }: TemplatePreviewSource, enabled = true) {
    const slug = useCompanySlug()
    const list = useCampaignTemplates(numberId ?? null, enabled)
    const offer = useOffer(offerId ?? null)
    const { data: me } = useCurrentUser()
    const template = value ? list.data?.templates.find((item) => item.templateId === value.templateId) : undefined
    const fixed: FixedData = {
        campanha: { nome: nome ?? "" },
        oferta: offer.data ? { nome: offer.data.nome, fimVigencia: offer.data.vigencia.fim ? format(new Date(offer.data.vigencia.fim), "dd/MM/yyyy", { locale: ptBR }) : "" } : null,
        empresa: { nome: me?.empresas.find((item) => item.slug === slug)?.nome ?? "" },
    }
    return {
        list,
        offer,
        template,
        missing: Boolean(value && list.data && !template),
        fixed,
        businessName: list.data?.numero ?? "WhatsApp",
    }
}
