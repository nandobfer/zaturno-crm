"use client"

import { useState } from "react"
import { useFormContext, useWatch } from "react-hook-form"
import type { CampaignData, CampaignInput, CampaignProductsInput } from "../../../schemas"
import type { AudiencePreviewDto } from "../../../types"
import type { AppliedFilterKey } from "../../../utils/audience"
import { hasActiveFilters, removeFilter, type FilterTextOptions } from "../../../utils/segment-filters"
import { AudiencePanel } from "../AudiencePanel"
import { AudienceClientsSheet } from "./AudienceClientsSheet"

interface AudienceAsideProps {
    data: AudiencePreviewDto | undefined
    loading: boolean
    fetching: boolean
    error: boolean
    onRetry: () => void
    products: CampaignProductsInput | null
    names: FilterTextOptions
    hasProducts: boolean
    readOnly: boolean
}

const dirty = { shouldDirty: true } as const

/**
 * Painel do público ao lado das etapas (#197): selo do público pronto, filtros aplicados com o X, a régua
 * e a lista "Clientes do público", onde quem edita a campanha tira e devolve clientes à mão.
 */
export function AudienceAside({ data, loading, fetching, error, onRetry, products, names, hasProducts, readOnly }: AudienceAsideProps) {
    const { control, setValue, getValues } = useFormContext<CampaignInput, unknown, CampaignData>()
    const segmento = useWatch({ control, name: "segmento" })
    const [listOpen, setListOpen] = useState(false)
    // Mouse ou foco no botão já busca a lista (calcular o público leva alguns segundos em bases grandes).
    const [warm, setWarm] = useState(false)
    const excluidos = segmento?.excluidos ?? []
    const badge = segmento?.publicoPronto?.nome ?? (hasActiveFilters(segmento?.filtros) ? "Personalizado" : "Toda a base")

    const removeAppliedFilter = (key: AppliedFilterKey) => {
        setValue("segmento.filtros", removeFilter(getValues("segmento.filtros"), key), dirty)
        if (getValues("segmento.publicoPronto")) setValue("segmento.publicoPronto", null, dirty)
    }
    const toggleClient = (clientId: string) => {
        const current = getValues("segmento.excluidos") ?? []
        setValue("segmento.excluidos", current.includes(clientId) ? current.filter((id) => id !== clientId) : [...current, clientId], dirty)
    }

    return (
        <>
            <AudiencePanel
                data={data}
                loading={loading}
                fetching={fetching}
                error={error}
                onRetry={onRetry}
                badge={badge}
                badgeReady={Boolean(segmento?.publicoPronto)}
                filtros={segmento?.filtros}
                onRemoveFilter={readOnly ? undefined : removeAppliedFilter}
                names={names}
                onOpenClients={() => setListOpen(true)}
                onWarmClients={() => setWarm(true)}
                hasList={Boolean(segmento?.lista?.clientIds.length)}
                hasProducts={hasProducts}
            />
            <AudienceClientsSheet
                open={listOpen}
                load={listOpen || warm}
                onOpenChange={setListOpen}
                segment={segmento as CampaignData["segmento"] | undefined}
                products={products}
                clientes={data?.clientes ?? 0}
                contatos={data?.contatos ?? 0}
                excluidos={excluidos}
                onToggle={readOnly ? undefined : toggleClient}
                onUndo={readOnly ? undefined : () => setValue("segmento.excluidos", [], dirty)}
            />
        </>
    )
}
