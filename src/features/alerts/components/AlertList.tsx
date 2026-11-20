"use client"

import { InfiniteRowList } from "@/components/crm/infinite-row-list"
import { Checkbox } from "@/components/zaturno/checkbox"
import { cn } from "@/lib/zaturno/utils"
import type { AlertDto } from "../types"
import { timeAgo } from "../utils/alert-display"
import { AlertIcon } from "./AlertIcon"

interface AlertListProps {
    alerts: readonly AlertDto[]
    selectedId: string | null
    onSelect: (id: string) => void
    hasMore: boolean
    isFetchingMore: boolean
    onLoadMore: () => void
    /** Marcar para ignorar em lote (#287); sem `onToggle`, a lista não tem caixas. */
    checkedIds?: ReadonlySet<string>
    onToggle?: (id: string) => void
}

const ROW_HEIGHT = 68

/** Lista da tela Alertas com rolagem infinita (virtualizada acima de 50); clicar abre o detalhe e a caixa só marca. */
export function AlertList({ alerts, selectedId, onSelect, hasMore, isFetchingMore, onLoadMore, checkedIds, onToggle }: AlertListProps) {
    return (
        <InfiniteRowList
            items={alerts}
            getKey={(alert) => alert.id}
            rowHeight={ROW_HEIGHT}
            hasMore={hasMore}
            isFetchingMore={isFetchingMore}
            onLoadMore={onLoadMore}
            loadingMoreText="Carregando mais alertas..."
            className="max-h-[60vh] lg:max-h-none lg:min-h-0 lg:flex-1"
            data-testid="alert-list"
            renderRow={(alert) => {
                const selected = alert.id === selectedId
                const checked = checkedIds?.has(alert.id) ?? false
                return (
                    <div
                        className={cn(
                            "flex h-full items-center border-b border-default transition-colors duration-fast ease-standard",
                            selected ? "bg-selected" : checked ? "bg-brand-subtlest" : "hover:bg-neutral-subtle-hovered",
                        )}
                    >
                        {onToggle && <Checkbox label={`Selecionar: ${alert.titulo}`} isLabelHidden checked={checked} onCheckedChange={() => onToggle(alert.id)} className="shrink-0 pl-200" />}
                        <button
                            type="button"
                            aria-current={selected || undefined}
                            onClick={() => onSelect(alert.id)}
                            className={cn(
                                "flex h-full min-w-0 flex-1 items-center gap-150 pr-200 text-left focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring",
                                onToggle ? "pl-150" : "pl-200",
                            )}
                        >
                            <AlertIcon tipo={alert.tipo} faixa={alert.faixa} />
                            <span className="min-w-0 flex-1">
                                <span className="block truncate text-body font-semibold text-default">{alert.titulo}</span>
                                <span className="mt-025 block truncate text-body-small text-subtlest">
                                    {alert.tipoLabel} · {timeAgo(alert.problemaDesde)}
                                </span>
                            </span>
                        </button>
                    </div>
                )
            }}
        />
    )
}
