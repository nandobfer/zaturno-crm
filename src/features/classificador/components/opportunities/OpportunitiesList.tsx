"use client"

import { CalendarPlus, FileText, Handshake, ListTodo } from "lucide-react"
import { ActionMenu } from "@/components/zaturno/action-menu"
import { InfiniteRowList } from "@/components/crm/infinite-row-list"
import { cn } from "@/lib/utils"
import { formatDay } from "@/features/clients/components/source-panels/panel-format"
import type { OpportunityDto } from "../../types"
import { formatPredicted, ClassificadorClassBadge, RepurchaseBadge } from "../ClassificadorBadges"

const ROW_HEIGHT = 60
const GRID = "grid items-center gap-3 px-3"
const COLUMNS = ["minmax(0,2fr)", "minmax(0,1fr)", "minmax(0,1.1fr)", "minmax(0,1fr)", "minmax(0,1fr)", "minmax(0,0.9fr)", "minmax(0,1fr)", "2.5rem"].join(" ")
const TH = "text-left text-xs font-medium uppercase tracking-wider text-muted-foreground"

/** Ações: só a ficha existe; Agendar visita, Nova tarefa e Criar negócio ficam "Em desenvolvimento". */
function RowActions({ item, onOpen }: { item: OpportunityDto; onOpen: () => void }) {
    const soon = (label: string, icon: typeof FileText) => ({ label, icon, description: "Em desenvolvimento", disabled: true, onSelect: () => {} })
    return (
        // O clique no menu (e nas opções, que estão num portal) não abre a ficha pela linha.
        <span onClick={(event) => event.stopPropagation()}>
            <ActionMenu
                label={`Ações de ${item.razaoSocial}`}
                size="sm"
                items={[{ label: "Abrir a ficha", icon: FileText, onSelect: onOpen }, soon("Agendar visita", CalendarPlus), soon("Nova tarefa", ListTodo), soon("Criar negócio", Handshake)]}
            />
        </span>
    )
}

const days = (value: number | null) => (value ? `a cada ${value} dias` : "—")

/** Uma oportunidade por linha (rolagem infinita, virtualizada acima de 50). */
export function OpportunitiesList({ items, hasMore, isFetchingMore, onLoadMore, onOpen }: { items: OpportunityDto[]; hasMore: boolean; isFetchingMore: boolean; onLoadMore: () => void; onOpen: (item: OpportunityDto) => void }) {
    return (
        <div className="overflow-x-auto">
            <div style={{ minWidth: 980 }}>
                <div style={{ gridTemplateColumns: COLUMNS }} className={cn(GRID, "border-b py-3")}>
                    <span className={TH}>Cliente</span>
                    <span className={TH}>Classe</span>
                    <span className={TH}>Recompra</span>
                    <span className={TH}>Vendedor</span>
                    <span className={TH}>Filial</span>
                    <span className={TH}>Última compra</span>
                    <span className={TH}>Próxima prevista</span>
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
                    data-testid="opportunities-list"
                    renderRow={(item) => (
                        <div style={{ gridTemplateColumns: COLUMNS }} onClick={() => onOpen(item)} className={cn(GRID, "h-full cursor-pointer border-b text-xs transition-colors hover:bg-muted/50")}>
                            <span className="min-w-0">
                                <span className="block truncate text-sm font-medium">{item.razaoSocial}</span>
                                <span className="block truncate text-muted-foreground">Frequência: {days(item.frequenciaMediaDias)}</span>
                            </span>
                            <span className="min-w-0">
                                <ClassificadorClassBadge classe={item.classe} nota={item.nota} size="sm" />
                            </span>
                            <span className="min-w-0">
                                <RepurchaseBadge status={item.recompra} size="sm" />
                            </span>
                            <span className="min-w-0 truncate">{item.vendedorNome ?? <span className="text-muted-foreground">Sem vendedor</span>}</span>
                            <span className="min-w-0 truncate">{item.filialNome ?? "—"}</span>
                            <span className="min-w-0 truncate">{item.ultimaCompraEm ? formatDay(item.ultimaCompraEm) : "—"}</span>
                            <span className="min-w-0 truncate">{item.proximaCompraEm ? formatPredicted(item.proximaCompraEm) : "—"}</span>
                            <span className="flex justify-end">
                                <RowActions item={item} onOpen={() => onOpen(item)} />
                            </span>
                        </div>
                    )}
                />
            </div>
        </div>
    )
}
