"use client"

import { MORNING_SUMMARY_CATALOG } from "@/features/whatsapp/template-mapping/catalogs"
import { NotificationTemplateSection } from "@/features/whatsapp/template-mapping/components/NotificationTemplateSection"
import { useMorningSummaryTemplates } from "../../hooks/useMorningSummarySettings"
import type { MorningSummarySettingsInput } from "../../schemas"
import type { MorningSummarySettingsDto } from "../../types"
import { MORNING_SUMMARY_EXAMPLE, resolveMorningSummarySource, type MorningSummarySourceType } from "../../utils/morning-summary-catalog"

type TemplateValue = MorningSummarySettingsInput["template"]

interface MorningSummaryTemplateSectionProps {
    value: TemplateValue
    onChange: (value: TemplateValue) => void
    /** Template gravado (nome, para quem só vê). */
    saved: MorningSummarySettingsDto["template"]
    canEdit: boolean
    businessName: string
    /** Número de envio do resumo (ZC-37): os templates são os da WABA dele. */
    numberId: string | null
}

/**
 * Template do resumo matinal (issue #90): o mapa de templates com o catálogo do resumo (vendedor, totais do dia e
 * link do Meu dia) e a prévia com um exemplo. Sem template, o resumo só chega a quem conversou com o número da
 * empresa nas últimas 24 h.
 */
export function MorningSummaryTemplateSection({ value, onChange, saved, canEdit, businessName, numberId }: MorningSummaryTemplateSectionProps) {
    const list = useMorningSummaryTemplates(canEdit, numberId)
    return (
        <NotificationTemplateSection<MorningSummarySourceType>
            id="resumo-matinal-template"
            value={value}
            onChange={(next) => onChange(next as TemplateValue)}
            savedName={saved?.name ?? null}
            canEdit={canEdit}
            businessName={businessName}
            list={list}
            catalog={MORNING_SUMMARY_CATALOG}
            resolve={(source) => resolveMorningSummarySource(source, MORNING_SUMMARY_EXAMPLE)}
            listLabel="Templates aprovados para o resumo matinal"
            hint={{
                withTemplate: "Quem conversou com o número de envio nas últimas 24 h recebe o resumo completo; os demais recebem este template.",
                withoutTemplate: "Sem template, só recebe quem conversou com o número de envio nas últimas 24 h.",
            }}
        />
    )
}
