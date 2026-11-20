"use client"

import { InfiniteRowList } from "@/components/crm/infinite-row-list"
import { cn } from "@/lib/utils"
import type { VisitDto } from "../types"
import { durationLabel } from "../utils/visit-format"
import { visitDistanceText, visitWhenText } from "../utils/visit-display"
import { PendingSyncBadge, VisitResultBadge, VisitStatusBadge } from "./VisitBadges"

interface VisitListProps {
    items: VisitDto[]
    showSeller: boolean
    /** Visitas com registro ainda no aparelho ("Aguardando envio"). */
    pendingIds: ReadonlySet<string>
    hasMore: boolean
    isFetchingMore: boolean
    onLoadMore: () => void
    onOpen: (visit: VisitDto) => void
}

const ROW_HEIGHT = 64
const GRID = "grid items-center gap-3 px-3"
const columns = (showSeller: boolean) => ["minmax(0,2fr)", ...(showSeller ? ["minmax(0,1fr)"] : []), "minmax(0,1.2fr)", "5rem", "minmax(0,1fr)", "minmax(0,1.2fr)", "minmax(0,1fr)"].join(" ")
const TH = "text-left text-xs font-medium uppercase tracking-wider text-muted-foreground"

/** Lista da tela Visitas (issue #51): cliente, data, duração, resultado, status e distância. */
export function VisitList({ items, showSeller, pendingIds, hasMore, isFetchingMore, onLoadMore, onOpen }: VisitListProps) {
    return (
        <div className="overflow-x-auto">
            <div style={{ minWidth: showSeller ? 900 : 760 }}>
                <div style={{ gridTemplateColumns: columns(showSeller) }} className={cn(GRID, "border-b py-3")}>
                    <span className={TH}>Cliente</span>
                    {showSeller && <span className={TH}>Vendedor</span>}
                    <span className={TH}>Data</span>
                    <span className={TH}>Duração</span>
                    <span className={TH}>Resultado</span>
                    <span className={TH}>Status</span>
                    <span className={TH}>Distância</span>
                </div>
                <InfiniteRowList
                    items={items}
                    getKey={(item) => item.id}
                    rowHeight={ROW_HEIGHT}
                    hasMore={hasMore}
                    isFetchingMore={isFetchingMore}
                    onLoadMore={onLoadMore}
                    loadingMoreText="Carregando mais visitas..."
                    data-testid="visit-list"
                    renderRow={(item) => (
                        <button type="button" onClick={() => onOpen(item)} style={{ gridTemplateColumns: columns(showSeller) }} className={cn(GRID, "h-full w-full border-b text-left transition-colors hover:bg-muted/50")} data-testid="visit-row">
                            <span className="min-w-0 truncate text-sm font-medium">{item.clientNome}</span>
                            {showSeller && <span className="min-w-0 truncate text-xs">{item.vendedorNome ?? "Vendedor sem acesso"}</span>}
                            <span className="min-w-0 truncate text-xs">{visitWhenText(item)}</span>
                            <span className="text-xs tabular-nums">{durationLabel(item.checkout?.duracaoMin)}</span>
                            <span>{item.checkout ? <VisitResultBadge resultado={item.checkout.resultado} /> : <span className="text-xs text-muted-foreground">—</span>}</span>
                            <span className="flex min-w-0 flex-wrap items-center gap-1">
                                <VisitStatusBadge status={item.status} />
                                <PendingSyncBadge show={pendingIds.has(item.id)} />
                            </span>
                            <span className={cn("min-w-0 truncate text-xs", item.checkin?.foraDoRaio && "font-medium text-amber-700 dark:text-amber-400")}>{visitDistanceText(item)}</span>
                        </button>
                    )}
                />
            </div>
        </div>
    )
}
