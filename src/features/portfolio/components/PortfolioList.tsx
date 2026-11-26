"use client"

import { InfiniteRowList } from "@/components/crm/infinite-row-list"
import { cn } from "@/lib/utils"
import { PurchaseStatusBadge } from "@/features/clients/components/PurchaseStatusBadge"
import type { PortfolioItemDto } from "@/features/clients/types"
import type { LeadStage } from "@/features/funnel/constants"
import { lastPurchaseText, placeText } from "../utils/format"
import { ClientActionsMenu } from "./ClientActionsMenu"
import { ClassificadorClassBadge } from "@/features/classificador/components/ClassificadorBadges"
import { NextStepCell } from "./NextStepCell"
import { ImportanceBadge, RevenueLine } from "@/features/client-importance/components/ImportanceBadge"
import { PortfolioMovementBadges } from "@/features/portfolios/components/badges/PortfolioBadges"
import { VisitCycleBadge } from "@/features/visits/components/VisitBadges"

export interface PortfolioRowActions {
    onOpenProfile: (item: PortfolioItemDto) => void
    /** Sem `funnel.view`, "Abrir lead" não aparece. */
    onOpenLead?: (item: PortfolioItemDto) => void
    /** Sem `funnel.create`, "Criar lead" não aparece. */
    onCreateLead?: (item: PortfolioItemDto, etapa: LeadStage) => void
    /** Sem "Tarefas e Agenda", a coluna Próximo passo e as ações não aparecem. */
    onSchedule?: (item: PortfolioItemDto) => void
    onNewTask?: (item: PortfolioItemDto) => void
    /** "Fazer check-in" (Visitas ligado e `visits.checkin`, issue #51). */
    onCheckIn?: (item: PortfolioItemDto) => void
}

interface PortfolioListProps extends PortfolioRowActions {
    items: PortfolioItemDto[]
    /** "Da equipe": coluna Vendedor. */
    showSeller: boolean
    hasMore: boolean
    isFetchingMore: boolean
    onLoadMore: () => void
}

const ROW_HEIGHT = 68
const GRID_BASE = "grid items-center gap-3 px-3"
const columns = (showSeller: boolean, showNextStep: boolean) =>
    ["minmax(0,2.2fr)", ...(showSeller ? ["minmax(0,1fr)"] : []), "minmax(0,1fr)", "minmax(0,1.2fr)", ...(showNextStep ? ["minmax(0,1.4fr)"] : []), "2.5rem"].join(" ")
const TH = "text-left text-xs font-medium uppercase tracking-wider text-muted-foreground"

function Row({ item, showSeller, showNextStep, actions }: { item: PortfolioItemDto; showSeller: boolean; showNextStep: boolean; actions: PortfolioRowActions }) {
    const open = () => actions.onOpenProfile(item)
    return (
        <div
            style={{ gridTemplateColumns: columns(showSeller, showNextStep) }}
            onClick={open}
            className={cn(GRID_BASE, "h-full w-full cursor-pointer border-b transition-colors hover:bg-muted/50")}
            data-testid="portfolio-row"
        >
            <button type="button" onClick={(event) => {
                    event.stopPropagation()
                    open()
                }} className="min-w-0 text-left focus-visible:outline-none focus-visible:underline">
                <span className="block truncate text-sm font-medium">{item.razaoSocial}</span>
                <span className="block truncate text-xs text-muted-foreground">{placeText(item)}</span>
            </button>
            {showSeller && <span className="min-w-0 truncate text-xs">{item.vendedorNome ?? <span className="text-muted-foreground">Vendedor sem acesso</span>}</span>}
            <span className="flex min-w-0 flex-wrap items-center gap-1">
                <PurchaseStatusBadge situacao={item.situacaoCompra} ultimaCompraEm={item.ultimaCompraEm} />
                <ImportanceBadge importancia={item.importancia} />
                {item.classificador && <ClassificadorClassBadge classe={item.classificador.classe} nota={item.classificador.nota} size="sm" />}
                <PortfolioMovementBadges cobertura={item.cobertura} voltaAoBolsaoEm={item.voltaAoBolsaoEm} semVendaVoltaEm={item.semVendaVoltaEm} />
                <VisitCycleBadge ciclo={item.visita} />
            </span>
            <span className="flex min-w-0 flex-col">
                <span className={cn("truncate text-xs", !item.ultimaCompraEm && "text-muted-foreground")}>{lastPurchaseText(item.ultimaCompraEm)}</span>
                <RevenueLine faturamento12m={item.importancia.faturamento12m} className="truncate text-xs text-muted-foreground" />
            </span>
            {showNextStep && <NextStepCell step={item.proximoPasso} />}
            <span className="flex justify-end">
                <ClientActionsMenu
                    clientName={item.razaoSocial}
                    onOpenProfile={open}
                    hasLead={Boolean(item.lead)}
                    onOpenLead={actions.onOpenLead && (() => actions.onOpenLead!(item))}
                    onCreateLead={actions.onCreateLead && ((etapa) => actions.onCreateLead!(item, etapa))}
                    onSchedule={actions.onSchedule && (() => actions.onSchedule!(item))}
                    onNewTask={actions.onNewTask && (() => actions.onNewTask!(item))}
                    onCheckIn={actions.onCheckIn && (() => actions.onCheckIn!(item))}
                />
            </span>
        </div>
    )
}

/** Clientes da Minha carteira: nome e local, vendedor (equipe), situação de compra e importância, última compra com o faturamento de 12 meses e o menu de ações. */
export function PortfolioList({ items, showSeller, hasMore, isFetchingMore, onLoadMore, ...actions }: PortfolioListProps) {
    const showNextStep = Boolean(actions.onNewTask)
    return (
        <div className="overflow-x-auto">
            <div style={{ minWidth: (showSeller ? 760 : 620) + (showNextStep ? 180 : 0) }}>
                <div style={{ gridTemplateColumns: columns(showSeller, showNextStep) }} className={cn(GRID_BASE, "border-b py-3")}>
                    <span className={TH}>Cliente</span>
                    {showSeller && <span className={TH}>Vendedor</span>}
                    <span className={TH}>Situação e importância</span>
                    <span className={TH}>Última compra</span>
                    {showNextStep && <span className={TH}>Próximo passo</span>}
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
                    renderRow={(item) => <Row item={item} showSeller={showSeller} showNextStep={showNextStep} actions={actions} />}
                />
            </div>
        </div>
    )
}
