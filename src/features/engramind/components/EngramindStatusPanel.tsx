"use client"

import { Skeleton } from "@/components/zaturno/skeleton"
import { ErrorState } from "@/components/feedback/ErrorState"
import { apiErrorMessage } from "@/lib/api"
import { useEngramindConnection } from "../hooks/useEngramind"
import { BootstrapCard } from "./BootstrapCard"
import { HealthCard } from "./HealthCard"
import { PendingWritesCard } from "./PendingWritesCard"

/** Aba "Rede de memórias": configuração automática, estado do contexto e pendências (ao vivo). */
export function EngramindStatusPanel({ readOnly }: { readOnly: boolean }) {
    const query = useEngramindConnection()
    if (query.isLoading) {
        return (
            <div className="flex flex-col gap-6" role="status" aria-label="Carregando o estado do Engramind">
                <Skeleton shape="rect" height="12rem" />
                <Skeleton shape="rect" height="8rem" />
            </div>
        )
    }
    if (query.isError || !query.data) return <ErrorState title="Não foi possível carregar o estado do Engramind" description={apiErrorMessage(query.error, "Tente novamente.")} onRetry={() => void query.refetch()} />
    return (
        <>
            <BootstrapCard state={query.data} readOnly={readOnly} />
            <HealthCard state={query.data} />
            <PendingWritesCard state={query.data} readOnly={readOnly} />
        </>
    )
}
