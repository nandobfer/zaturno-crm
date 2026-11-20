"use client"

import { useFormContext } from "react-hook-form"
import { FormToggleCard, ToggleCard } from "@/components/crm/toggle-card"
import { useSetOfferActive } from "../../hooks/useOffers"
import type { OfferData } from "../../schemas"
import type { OfferDto } from "../../types"
import { ACTIVE_DESCRIPTION } from "../shared/OfferHeaderFields"

const CARD = { id: "offer-ativa", label: "Oferta ativa", onLabel: "Ativa", offLabel: "Inativa" } as const

interface OfferActiveToggleProps {
    offer: OfferDto | null
    /** Travada por campanha em andamento: grava na hora (única ação possível). */
    locked: boolean
    canEdit: boolean
    disabled: boolean
    /** "Encerrada em dd/mm/aaaa" quando a vigência do formulário já terminou. */
    endedAt: string | null
    setActive: ReturnType<typeof useSetOfferActive>
}

/**
 * O único "Oferta ativa" da página da oferta, no painel lateral (#78): vigência terminada → desligado
 * e travado com a data; travada por campanha → grava na hora; senão é campo do formulário (Salvar).
 */
export function OfferActiveToggle({ offer, locked, canEdit, disabled, endedAt, setActive }: OfferActiveToggleProps) {
    const { control } = useFormContext<OfferData>()
    if (endedAt) {
        return <ToggleCard {...CARD} checked={false} onCheckedChange={() => {}} disabled title={endedAt} description={`${endedAt}. Para usar a oferta de novo, mude a vigência.`} />
    }
    if (offer && locked && canEdit) {
        return (
            <ToggleCard
                {...CARD}
                checked={offer.ativa}
                onCheckedChange={(checked) => setActive.mutate({ id: offer.id, ativa: checked })}
                description="Em campanha, só é possível ativar ou desativar a oferta."
            />
        )
    }
    return <FormToggleCard {...CARD} name="ativa" control={control} description={ACTIVE_DESCRIPTION} disabled={disabled} />
}
