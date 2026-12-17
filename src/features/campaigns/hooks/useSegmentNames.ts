"use client"

import { useMemo } from "react"
import { useCompanyMembers } from "@/features/companies/hooks/useCompanyDirectory"
import { useClassificadorStatus } from "@/features/classificador/hooks/useClassificador"
import { useFunnelBoard } from "@/features/funnel/hooks/useFunnelBoard"
import type { SegmentInput } from "../schemas"
import type { FilterTextOptions } from "../utils/segment-filters"
import { useSegmentProductNames } from "./useSegmentProductNames"
import { useSegmentClientFields } from "./useSegmentClientFields"

/** Nomes dos produtos, vendedores, classes do Classificador, etapas do funil e campos do cliente para os textos dos filtros do segmento (#197). */
export function useSegmentNames(segment: SegmentInput | undefined): FilterTextOptions {
    const { productName } = useSegmentProductNames(segment)
    const members = useCompanyMembers(Boolean(segment?.filtros.carteira?.vendedores.length))
    const classificador = useClassificadorStatus().data
    const { labelOf: stageLabel } = useFunnelBoard()
    const clientFields = useSegmentClientFields(Boolean(segment?.filtros.camposCliente?.length))
    return useMemo(() => {
        const sellers = new Map((members.data ?? []).map((member) => [member.id, member.nome]))
        const fields = new Map((clientFields.data ?? []).map((field) => [field.chave, field.rotulo]))
        return {
            productName,
            sellerName: (id: string) => sellers.get(id),
            classificadorClasses: classificador?.ativo ? new Map(classificador.classes.map((item) => [item.id, item.nome])) : undefined,
            stageLabel,
            clientFieldLabel: (chave: string) => fields.get(chave),
        }
    }, [productName, members.data, classificador, stageLabel, clientFields.data])
}
