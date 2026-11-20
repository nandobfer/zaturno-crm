"use client"

import { useMemo } from "react"
import type { ProductStockRow } from "../types"
import { availableInBranches, branchStockWarning, hasStockInBranches, type BranchStockWarning } from "../utils/branch-warning"
import { useStockAccess, useStockLookup } from "./useStock"
import { useStockRealtime } from "./useStockRealtime"

export interface BranchStockView {
    /** `stock.view` e fonte de estoque. Sem isso, nada de estoque aparece. */
    enabled: boolean
    isLoading: boolean
    row(productId: string): ProductStockRow | undefined
    warning(productId: string): BranchStockWarning | null
    hasStock(productId: string): boolean
    available(productId: string): number
}

/**
 * Estoque dos produtos nas filiais escolhidas de uma oferta ou campanha (issue #116, seção 5).
 * `filialIds` `null` = todas as filiais da empresa.
 */
export function useBranchStock(productIds: readonly string[], filialIds: readonly string[] | null): BranchStockView {
    const access = useStockAccess()
    const lookup = useStockLookup(productIds, { enabled: access.enabled })
    useStockRealtime()
    return useMemo(() => {
        const rows = new Map((access.enabled ? (lookup.data?.items ?? []) : []).map((row) => [row.productId, row]))
        return {
            enabled: access.enabled,
            isLoading: access.isLoading || (access.enabled && lookup.isLoading),
            row: (id) => rows.get(id),
            warning: (id) => branchStockWarning(rows.get(id), filialIds),
            hasStock: (id) => hasStockInBranches(rows.get(id), filialIds),
            available: (id) => availableInBranches(rows.get(id), filialIds),
        }
    }, [access.enabled, access.isLoading, lookup.data, lookup.isLoading, filialIds])
}
