"use client"

import { InfiniteRowList } from "@/components/crm/infinite-row-list"
import { SelectionCheckbox } from "@/components/crm/selection-checkbox"
import { cn } from "@/lib/utils"
import { PurchaseStatusBadge } from "@/features/clients/components/PurchaseStatusBadge"
import { clientSellerLabel } from "@/features/clients/utils/client-bolsao"
import { ClientActionsMenu } from "@/features/portfolio/components/ClientActionsMenu"
import { lastPurchaseText, placeText } from "@/features/portfolio/utils/format"
import type { PortfoliosClientItemDto } from "../../types"
import { PortfolioMovementBadges } from "../badges/PortfolioBadges"
import { formatDay } from "@/features/clients/components/source-panels/panel-format"
import { formatMonth } from "@/features/purchase-history/utils/months"

interface PortfolioClientsListProps {
    items: PortfoliosClientItemDto[]
    hasMore: boolean
    isFetchingMore: boolean
    onLoadMore: () => void
    onOpenProfile: (item: PortfoliosClientItemDto) => void
    /** Filtro "Comprou o produto" ativo: a última coluna mostra a compra do produto. */
    productPurchase?: boolean
    /** Seleção (sem `portfolios.transfer`, a lista fica só de leitura). */
    selection?: {
        selected: ReadonlySet<string>
        onToggle: (id: string) => void
        onToggleAll: () => void
        allState: boolean | "mixed"
    }
}

const ROW_HEIGHT = 68
const GRID_BASE = "grid items-center gap-3 px-3"
const columns = (selectable: boolean) => [...(selectable ? ["1.25rem"] : []), "minmax(0,2fr)", "minmax(0,1.1fr)", "minmax(0,1.6fr)", "minmax(0,1fr)", "2.5rem"].join(" ")
const TH = "text-left text-xs font-medium uppercase tracking-wider text-muted-foreground"

/** Clientes da tela Carteiras: nome e local, vendedor (ou Bolsão), situação com os selos, última compra. */
export function PortfolioClientsList({ items, hasMore, isFetchingMore, onLoadMore, onOpenProfile, productPurchase = false, selection }: PortfolioClientsListProps) {
    const grid = columns(Boolean(selection))
    return (
        <div className="overflow-x-auto">
            <div style={{ minWidth: 860 }}>
                <div style={{ gridTemplateColumns: grid }} className={cn(GRID_BASE, "border-b py-3")}>
                    {selection && <SelectionCheckbox checked={selection.allState} onToggle={selection.onToggleAll} label="Selecionar os clientes carregados" />}
                    <span className={TH}>Cliente</span>
                    <span className={TH}>Vendedor</span>
                    <span className={TH}>Situação de compra</span>
                    <span className={TH}>{productPurchase ? "Compra do produto" : "Última compra"}</span>
                    <span className="sr-only">Ações</span>
                </div>
                <InfiniteRowList
                    items={items}
                    getKey={(item) => item.id}
                    rowHeight={ROW_HEIGHT}
                    hasMore={hasMore}
                    isFetchingMore={isFetchingMore}
                    onLoadMore={onLoadMore}
                    loadingMoreText="Carregando mais clientes..."
                    renderRow={(item) => (
                        <div
                            style={{ gridTemplateColumns: grid }}
                            onClick={() => onOpenProfile(item)}
                            className={cn(GRID_BASE, "h-full w-full cursor-pointer border-b transition-colors hover:bg-muted/50", selection?.selected.has(item.id) && "bg-primary/5")}
                            data-testid="portfolios-client-row"
                        >
                            {selection && <SelectionCheckbox checked={selection.selected.has(item.id)} onToggle={() => selection.onToggle(item.id)} label={`Selecionar ${item.razaoSocial}`} />}
                            <span className="min-w-0">
                                <span className="block truncate text-sm font-medium">{item.razaoSocial}</span>
                                <span className="block truncate text-xs text-muted-foreground">{placeText(item)}</span>
                            </span>
                            <span className={cn("min-w-0 truncate text-xs", !item.vendedorId && "text-muted-foreground")}>{clientSellerLabel(item)}</span>
                            <span className="flex min-w-0 flex-wrap items-center gap-1">
                                <PurchaseStatusBadge situacao={item.situacaoCompra} ultimaCompraEm={item.ultimaCompraEm} />
                                <PortfolioMovementBadges cobertura={item.cobertura} voltaAoBolsaoEm={item.voltaAoBolsaoEm} semVendaVoltaEm={item.semVendaVoltaEm} />
                            </span>
                            {productPurchase ? <ProductPurchaseCell compra={item.compraProduto ?? null} /> : <span className={cn("min-w-0 truncate text-xs", !item.ultimaCompraEm && "text-muted-foreground")}>{lastPurchaseText(item.ultimaCompraEm)}</span>}
                            <span className="flex justify-end">
                                <ClientActionsMenu clientName={item.razaoSocial} onOpenProfile={() => onOpenProfile(item)} />
                            </span>
                        </div>
                    )}
                />
            </div>
        </div>
    )
}

/** "Comprou o produto": o produto e o dia da compra (ou o mês, quando a fonte não informa o dia). */
function ProductPurchaseCell({ compra }: { compra: PortfoliosClientItemDto["compraProduto"] }) {
    if (!compra) return <span className="min-w-0 truncate text-xs text-muted-foreground">—</span>
    return (
        <span className="min-w-0 text-xs">
            <span className="block truncate font-medium" title={compra.produto}>
                {compra.produto}
            </span>
            <span className="block truncate text-muted-foreground">{compra.em ? formatDay(compra.em) : formatMonth(compra.mes)}</span>
        </span>
    )
}
