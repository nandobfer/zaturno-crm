"use client"

import { useState } from "react"
import { AnimatePresence, motion } from "framer-motion"
import { Skeleton } from "@/components/ui/skeleton"
import { ErrorState } from "@/components/feedback/ErrorState"
import { listItem } from "@/components/motion/presets"
import { apiErrorMessage } from "@/lib/api"
import { usePermissions } from "@/features/users/hooks/usePermissions"
import type { DataEntity } from "@/features/data-sources/constants"
import { PurchaseImportMenu } from "@/features/purchase-history/components/PurchaseImportMenu"
import { useDataSources, useDataSourcesRealtime } from "../../hooks/useDataSources"
import { ApiTokensCard } from "./ApiTokensCard"
import { ChangeSourceDialog } from "./ChangeSourceDialog"
import { EntitySourceRow } from "./EntitySourceRow"

/**
 * Aba "Fontes de dados" (ADR 0001): de onde vêm clientes, produtos e ofertas da empresa,
 * quantos registros cada uma tem, a última sincronização e as ações de quem gerencia
 * (`settings.datasources.manage`): trocar a fonte.
 */
export function DataSourcesTab() {
    const { can } = usePermissions()
    const canManage = can("settings.datasources.manage")
    const { data, isLoading, isError, error, refetch } = useDataSources()
    useDataSourcesRealtime()
    const [editing, setEditing] = useState<DataEntity | null>(null)

    if (isLoading) {
        return (
            <div className="space-y-3 rounded-md border bg-card p-4" aria-busy="true">
                <Skeleton className="h-6 w-1/3" />
                {Array.from({ length: 4 }, (_, index) => (
                    <Skeleton key={index} className="h-12 w-full" />
                ))}
            </div>
        )
    }
    if (isError || !data) {
        return (
            <div className="rounded-md border bg-card">
                <ErrorState title="Não foi possível carregar as fontes de dados" description={apiErrorMessage(error, "Tente novamente em instantes.")} onRetry={() => void refetch()} />
            </div>
        )
    }

    const editingRow = data.entidades.find((row) => row.entidade === editing) ?? null
    return (
        <div className="space-y-4">
            <section className="rounded-md border bg-card p-4" aria-labelledby="fontes-title">
                <h2 id="fontes-title" className="text-sm font-semibold">
                    De onde vêm os dados desta empresa
                </h2>
                <p className="mt-0.5 text-xs text-muted-foreground">
                    Cada tipo de dado tem uma fonte. O que vem da fonte fica travado no CRM e é atualizado por ela; cadastro e planilha continuam disponíveis.
                </p>
                <ul className="mt-2 divide-y">
                    <AnimatePresence initial={false}>
                        {data.entidades.map((row) => (
                            <motion.li key={row.entidade} variants={listItem} initial="hidden" animate="visible" exit="exit">
                                <EntitySourceRow
                                    row={row}
                                    canManage={canManage}
                                    onChange={() => setEditing(row.entidade)}
                                    extra={row.entidade === "historicoCompras" ? <PurchaseImportMenu fonte={row.fonte?.conector ?? null} /> : undefined}
                                />
                            </motion.li>
                        ))}
                    </AnimatePresence>
                </ul>
            </section>

            <ApiTokensCard canManage={canManage} />

            <ChangeSourceDialog row={editingRow} open={editing !== null} onOpenChange={(open) => !open && setEditing(null)} />
        </div>
    )
}
