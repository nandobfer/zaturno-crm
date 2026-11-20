"use client"

import { useMemo } from "react"
import { useCompanyMembers } from "@/features/companies/hooks/useCompanyDirectory"
import { useGarimpeiroStatus } from "@/features/garimpeiro/hooks/useGarimpeiro"
import type { SegmentInput } from "../schemas"
import type { FilterTextOptions } from "../utils/segment-filters"
import { useSegmentProductNames } from "./useSegmentProductNames"

/** Nomes dos produtos, vendedores e classes do Garimpeiro para os textos dos filtros do segmento (#197). */
export function useSegmentNames(segment: SegmentInput | undefined): FilterTextOptions {
    const { productName } = useSegmentProductNames(segment)
    const members = useCompanyMembers(Boolean(segment?.filtros.carteira?.vendedores.length))
    const garimpeiro = useGarimpeiroStatus().data
    return useMemo(() => {
        const sellers = new Map((members.data ?? []).map((member) => [member.id, member.nome]))
        return {
            productName,
            sellerName: (id: string) => sellers.get(id),
            garimpeiroClasses: garimpeiro?.ativo ? new Map(garimpeiro.classes.map((item) => [item.id, item.nome])) : undefined,
        }
    }, [productName, members.data, garimpeiro])
}
