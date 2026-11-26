"use client"

import { useMemo } from "react"
import { useCompanyMembers } from "@/features/companies/hooks/useCompanyDirectory"
import { useClassificadorStatus } from "@/features/classificador/hooks/useClassificador"
import { useFunnelBoard } from "@/features/funnel/hooks/useFunnelBoard"
import type { SegmentInput } from "../schemas"
import type { FilterTextOptions } from "../utils/segment-filters"
import { useSegmentProductNames } from "./useSegmentProductNames"

/** Nomes dos produtos, vendedores, classes do Classificador e etapas do funil para os textos dos filtros do segmento (#197). */
export function useSegmentNames(segment: SegmentInput | undefined): FilterTextOptions {
    const { productName } = useSegmentProductNames(segment)
    const members = useCompanyMembers(Boolean(segment?.filtros.carteira?.vendedores.length))
    const classificador = useClassificadorStatus().data
    const { labelOf: stageLabel } = useFunnelBoard()
    return useMemo(() => {
        const sellers = new Map((members.data ?? []).map((member) => [member.id, member.nome]))
        return {
            productName,
            sellerName: (id: string) => sellers.get(id),
            classificadorClasses: classificador?.ativo ? new Map(classificador.classes.map((item) => [item.id, item.nome])) : undefined,
            stageLabel,
        }
    }, [productName, members.data, classificador, stageLabel])
}
