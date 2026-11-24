"use client"

import { useState } from "react"
import { useWatch, type Control } from "react-hook-form"
import { useOffer } from "@/features/offers/hooks/useOffers"
import { isSelectableOffer, OFFER_WITHOUT_PRICE_MESSAGE } from "@/features/offers/constants"
import { periodFromForm, sellableOfferItems, todayBrasilia } from "@/features/offers/pricing"
import { useCampaignPriceUfs } from "./useCampaignPriceUfs"
import type { CampaignData, CampaignInput } from "../schemas"
import type { SubmitBlocker } from "../components/wizard/ConfirmStep"
import { dispatchEndsAfterPeriod, periodIssues } from "../utils/campaign-situation"
import { usesOfferData } from "../utils/template-variables"
import { useChannelLimit } from "./useChannelLimit"
import { usePlanWithChannelLimit } from "./usePlanWithChannelLimit"
import { toStartDate } from "../utils/start-date"
import type { WizardIssue } from "../utils/wizard-issues"
import { periodEndIssue } from "../utils/campaign-change"

interface SubmitChecksInput {
    control: Control<CampaignInput, unknown, CampaignData>
    audience: { contatos: number }
    enabled: boolean
    /** Pendências do assistente (`utils/wizard-issues.ts`): uma linha por item que falta. */
    issues: readonly WizardIssue[]
    /**
     * Alteração de campanha em andamento (#293): o início, o público e o limite de 24 h não valem mais; a
     * oferta só é conferida se mudou; o término previsto parte de agora com os envios que faltam.
     */
    change?: { pendentes: number; offerChanged: boolean } | null
}

/**
 * O que impede submeter (pendências) e o que só merece um aviso antes de enviar para aprovação: mensagem
 * com dados da oferta numa campanha sem oferta e previsão de término dos envios depois da data fim.
 */
export function useSubmitChecks({ control, audience, enabled, issues, change = null }: SubmitChecksInput) {
    const [offerId, oferta, template, inicio, periodo, agenda, segmento, numberId] = useWatch({
        control,
        name: ["offerId", "oferta", "template", "agenda.inicio", "periodo", "agenda", "segmento.filiais", "whatsappNumberId"],
    })
    const modo = oferta?.modo ?? "oferta"
    const offer = useOffer(modo === "oferta" ? offerId : null)
    const priceUfs = useCampaignPriceUfs(segmento ?? "todas", offer.data)
    // Oferta ativa sem nenhum produto com preço final nas UFs da campanha (#132; R$ 0,00 = brinde, ZC-35).
    const offerWithoutPrice = Boolean(offer.data && priceUfs && isSelectableOffer(offer.data) && sellableOfferItems(offer.data.itens, priceUfs.ufs, periodFromForm(offer.data.vigenciaDias), todayBrasilia()).length === 0)
    const channel = useChannelLimit(numberId ?? null, enabled)
    // Instante fixo da tela: a prévia do término na alteração parte de "agora" sem refazer a cada render.
    const [now] = useState(() => new Date())
    const schedule = usePlanWithChannelLimit({ inicio: change ? now : agenda?.inicio, janela: agenda?.janela ?? { de: "08:30", ate: "17:30" }, porMinuto: Number(agenda?.porMinuto ?? 8), total: change ? change.pendentes : audience.contatos, numberId: numberId ?? null })
    const endIssue = change ? periodEndIssue(periodo?.fim, periodo?.inicio) : null
    const period = change ? (endIssue ? [endIssue] : []) : periodIssues({ periodo, agendaInicio: toStartDate(inicio) })
    const checkOffer = !change || change.offerChanged

    const stepLines: SubmitBlocker[] = issues.filter((issue) => issue.line).map((issue) => ({ message: issue.line!, step: issue.step, field: issue.field }))

    const blockers = [
        ...stepLines,
        checkOffer && modo === "oferta" && (!offerId || (offer.data && !isSelectableOffer(offer.data))) ? { message: "Escolha uma oferta ativa, produtos avulsos ou siga sem oferta.", step: "oferta" as const, field: "offerId" } : null,
        checkOffer && modo === "oferta" && offerWithoutPrice ? { message: OFFER_WITHOUT_PRICE_MESSAGE, step: "oferta" as const, field: "offerId" } : null,
        checkOffer && modo === "produtos" && !(oferta?.productIds ?? []).length ? { message: "Escolha ao menos um produto avulso ou siga sem oferta.", step: "oferta" as const, field: "oferta.productIds" } : null,
        ...period.map((message) => ({ message, step: "agenda" as const, field: message.startsWith("O início dos envios") ? "agenda.inicio" : "periodo" })),
        !change && !toStartDate(inicio) ? { message: "Defina a data de início dos envios na etapa Agenda.", step: "agenda" as const, field: "agenda.inicio" } : null,
        !change && audience.contatos === 0 ? { message: "O público está vazio: ajuste o segmento.", step: "segmento" as const } : null,
        !change && channel.isError ? { message: "Não foi possível obter o limite de 24 h do número de envio na Meta.", step: "agenda" as const } : null,
        !change && numberId && channel.isPending && !channel.isError ? { message: "Consultando o limite de 24 h do número de envio na Meta…", step: null } : null,
    ].filter((item): item is SubmitBlocker => Boolean(item))

    const warnings: SubmitBlocker[] = [
        modo !== "oferta" && usesOfferData(template) ? { message: "A mensagem usa dados da oferta (nome ou fim da vigência), mas a campanha não tem oferta: essas variáveis vão sem valor.", step: "whatsapp" as const } : null,
        (!change || change.pendentes > 0) && dispatchEndsAfterPeriod(periodo?.fim, schedule.plan?.terminoPrevisto) ? { message: "A previsão de término dos envios passa da data fim da campanha.", step: "agenda" as const } : null,
    ].filter((item): item is NonNullable<typeof item> => Boolean(item))

    return { blockers, warnings }
}
