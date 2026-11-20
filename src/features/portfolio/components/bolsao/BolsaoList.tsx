"use client"

import { Hand, HandHelping, MessageCircle } from "lucide-react"
import { Button } from "@/components/ui/button"
import { DropdownMenuItem } from "@/components/ui/dropdown-menu"
import { InfiniteRowList } from "@/components/crm/infinite-row-list"
import { SelectionCheckbox } from "@/components/crm/selection-checkbox"
import { cn } from "@/lib/utils"
import { PurchaseStatusBadge } from "@/features/clients/components/PurchaseStatusBadge"
import type { ClientBolsaoItemDto } from "@/features/clients/types"
import { bolsaoSinceText, placeText, waitingConversationText } from "../../utils/format"
import { ClientActionsMenu } from "../ClientActionsMenu"

interface BolsaoListProps {
    items: ClientBolsaoItemDto[]
    hasMore: boolean
    isFetchingMore: boolean
    onLoadMore: () => void
    onOpenProfile: (item: ClientBolsaoItemDto) => void
    /** "Assumir" (com conversa esperando); sem `conversations.take`, não aparece. */
    onTake?: (item: ClientBolsaoItemDto) => void
    /** Cliente sendo assumido agora (botão desabilitado). */
    takingId?: string | null
    /** "Pedir para minha carteira" no menu (issue #88); sem a permissão, não aparece. */
    onRequest?: (item: ClientBolsaoItemDto) => void
    /** Seleção (tela Carteiras: "Atribuir a…"). */
    selection?: {
        selected: ReadonlySet<string>
        onToggle: (id: string) => void
        onToggleAll: () => void
        allState: boolean | "mixed"
    }
}

const ROW_HEIGHT = 64
const GRID_BASE = "grid items-center gap-3 px-3"
const columns = (selectable: boolean) => [...(selectable ? ["1.25rem"] : []), "minmax(0,2fr)", "minmax(0,1fr)", "minmax(0,1.5fr)", "minmax(0,1.4fr)", "2.5rem"].join(" ")
const TH = "text-left text-xs font-medium uppercase tracking-wider text-muted-foreground"

function Row({ item, onOpenProfile, onTake, takingId, onRequest, selection }: { item: ClientBolsaoItemDto } & Pick<BolsaoListProps, "onOpenProfile" | "onTake" | "takingId" | "onRequest" | "selection">) {
    const open = () => onOpenProfile(item)
    return (
        <div
            style={{ gridTemplateColumns: columns(Boolean(selection)) }}
            onClick={open}
            className={cn(GRID_BASE, "h-full w-full cursor-pointer border-b transition-colors hover:bg-muted/50", selection?.selected.has(item.id) && "bg-primary/5")}
            data-testid="bolsao-row"
        >
            {selection && <SelectionCheckbox checked={selection.selected.has(item.id)} onToggle={() => selection.onToggle(item.id)} label={`Selecionar ${item.razaoSocial}`} />}
            <button
                type="button"
                onClick={(event) => {
                    event.stopPropagation()
                    open()
                }}
                className="min-w-0 text-left focus-visible:underline focus-visible:outline-none"
            >
                <span className="block truncate text-sm font-medium">{item.razaoSocial}</span>
                <span className="block truncate text-xs text-muted-foreground">{placeText(item)}</span>
            </button>
            <span className="min-w-0">
                <PurchaseStatusBadge situacao={item.situacaoCompra} ultimaCompraEm={item.ultimaCompraEm} />
            </span>
            <span className="min-w-0 text-xs">
                <span className="block truncate">{item.motivoTexto}</span>
                {item.pedido ? (
                    <span className="block truncate font-medium text-sky-700 dark:text-sky-300">Pedido por {item.pedido.solicitanteNome} em análise</span>
                ) : (
                    <span className="block truncate text-muted-foreground">{bolsaoSinceText(item.desde)}</span>
                )}
            </span>
            <span className="flex min-w-0 items-center gap-2">
                {item.conversaEsperando && (
                    <>
                        <span className="inline-flex min-w-0 items-center gap-1 truncate rounded-full border border-amber-200 bg-amber-50 px-2 py-0.5 text-[11px] font-medium text-amber-700 dark:border-amber-900/50 dark:bg-amber-950/30 dark:text-amber-400">
                            <MessageCircle className="h-3 w-3 shrink-0" aria-hidden />
                            <span className="truncate">{waitingConversationText(item.conversaEsperando.desde)}</span>
                        </span>
                        {onTake && (
                            <Button
                                size="sm"
                                className="h-7 shrink-0 px-2 text-xs"
                                disabled={takingId === item.id}
                                onClick={(event) => {
                                    event.stopPropagation()
                                    onTake(item)
                                }}
                            >
                                <Hand className="mr-1 h-3.5 w-3.5" aria-hidden /> Assumir
                            </Button>
                        )}
                    </>
                )}
            </span>
            <span className="flex justify-end">
                <ClientActionsMenu clientName={item.razaoSocial} onOpenProfile={open}>
                    {onRequest && !item.pedido && (
                        <DropdownMenuItem onSelect={() => onRequest(item)}>
                            <HandHelping className="mr-2 h-4 w-4" aria-hidden /> Pedir para minha carteira
                        </DropdownMenuItem>
                    )}
                </ClientActionsMenu>
            </span>
        </div>
    )
}

/** Clientes sem dono das filiais da pessoa: motivo, tempo no Bolsão (ou o pedido em análise), conversa esperando e "Assumir". */
export function BolsaoList({ items, hasMore, isFetchingMore, onLoadMore, ...actions }: BolsaoListProps) {
    const selection = actions.selection
    return (
        <div className="overflow-x-auto">
            <div style={{ minWidth: selection ? 850 : 820 }}>
                <div style={{ gridTemplateColumns: columns(Boolean(selection)) }} className={cn(GRID_BASE, "border-b py-3")}>
                    {selection && <SelectionCheckbox checked={selection.allState} onToggle={selection.onToggleAll} label="Selecionar os clientes carregados" />}
                    <span className={TH}>Cliente</span>
                    <span className={TH}>Situação de compra</span>
                    <span className={TH}>Motivo</span>
                    <span className={TH}>Conversa</span>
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
                    renderRow={(item) => <Row item={item} {...actions} />}
                />
            </div>
        </div>
    )
}
