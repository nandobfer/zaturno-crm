"use client"

import { useDeferredValue, useMemo, useState } from "react"
import { AnimatePresence, motion, useReducedMotion } from "framer-motion"
import { format, parseISO } from "date-fns"
import { Loader2, Users } from "lucide-react"
import { Button } from "@/components/zaturno/button"
import { Checkbox } from "@/components/zaturno/checkbox"
import { EmptyState } from "@/components/feedback/EmptyState"
import { InfiniteRowList } from "@/components/crm/infinite-row-list"
import { Search } from "@/components/zaturno/search"
import { Drawer } from "@/components/zaturno/drawer"
import { Skeleton } from "@/components/zaturno/skeleton"
import { cn } from "@/lib/utils"
import { PURCHASE_STATUS_LABELS } from "@/features/clients/constants"
import { useAudienceClients } from "../../../hooks/useAudienceExtras"
import type { CampaignProductsInput, SegmentInput } from "../../../schemas"
import type { AudienceClientRowDto } from "../../../types"
import { moneyShort } from "../../../utils/segment-filters"
import { filterAudienceRows } from "../../../utils/audience-clients"

interface AudienceClientsSheetProps {
    open: boolean
    onOpenChange: (open: boolean) => void
    /** Carregar a lista mesmo fechada (o botão já recebeu o mouse ou o foco). */
    load?: boolean
    segment: SegmentInput | undefined
    products: CampaignProductsInput | null
    /** Público atual (já sem os tirados à mão). */
    clientes: number
    contatos: number
    /** Tirados à mão (do formulário). */
    excluidos: readonly string[]
    /** Tira (ou devolve) um cliente; ausente = somente leitura. */
    onToggle?: (clientId: string) => void
    /** Devolve todos os tirados à mão. */
    onUndo?: () => void
}

const SITUATION_BADGE: Record<AudienceClientRowDto["situacao"], string> = {
    ativo: "bg-success text-success",
    em_risco: "bg-warning text-warning",
    inativo: "bg-danger text-danger",
    sem_compra: "bg-muted text-muted-foreground",
}

const noop = () => undefined

const GRID = "grid grid-cols-[28px_minmax(0,2fr)_minmax(0,1fr)_minmax(0,1fr)_minmax(0,1fr)_minmax(0,1.2fr)] items-center gap-3"

/**
 * "Clientes do público" (#197): o time confere os nomes e desmarca quem não deve receber. A linha
 * desmarcada fica riscada (tirada à mão) e pode ser marcada de novo; "Desfazer" devolve todos. A lista vem
 * inteira numa consulta; a busca filtra na tela e a rolagem é virtualizada.
 */
export function AudienceClientsSheet({ open, onOpenChange, load = open, segment, products, clientes, contatos, excluidos, onToggle, onUndo }: AudienceClientsSheetProps) {
    const [busca, setBusca] = useState("")
    const reduce = useReducedMotion()
    const query = useAudienceClients(segment, products, load)
    const deferredBusca = useDeferredValue(busca)
    const all = query.data?.itens
    const rows = useMemo(() => filterAudienceRows(all ?? [], deferredBusca), [all, deferredBusca])
    const total = all?.length ?? 0
    const removed = new Set(excluidos)
    const refreshing = query.isFetching && !query.isLoading

    return (
        <Drawer
            open={open}
            onOpenChange={onOpenChange}
            size="lg"
            // Seis colunas por linha: mais largo que o `lg` do DS (640px), como o painel antigo (768px).
            className="sm:max-w-3xl"
            title="Clientes do público"
            description={`${clientes.toLocaleString("pt-BR")} cliente${clientes === 1 ? "" : "s"} · ${contatos.toLocaleString("pt-BR")} contato${contatos === 1 ? "" : "s"} com WhatsApp.${onToggle ? " Desmarque quem não deve receber." : ""}`}
        >
            <div className="flex h-full min-h-0 flex-col gap-4">
                <div className="flex items-center gap-3">
                    <Search label="Buscar por cliente, cidade ou vendedor" value={busca} onValueChange={setBusca} placeholder="Buscar por cliente, cidade ou vendedor" className="flex-1" disabled={query.isLoading} />
                    <AnimatePresence initial={false}>
                        {refreshing && (
                            <motion.span key="atualizando" initial={reduce ? false : { opacity: 0 }} animate={{ opacity: 1 }} exit={reduce ? undefined : { opacity: 0 }} className="flex shrink-0 items-center gap-1.5 text-xs text-muted-foreground" role="status">
                                <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden /> Atualizando…
                            </motion.span>
                        )}
                    </AnimatePresence>
                </div>
                <div className={cn(GRID, "border-b pb-2 text-xs font-medium text-muted-foreground")} aria-hidden>
                    <span />
                    <span>Cliente</span>
                    <span>Situação</span>
                    <span>Última compra</span>
                    <span>Fat. 12 meses</span>
                    <span>Vendedor</span>
                </div>
                <div className="min-h-0 flex-1">
                    {query.isLoading ? (
                        <div className="space-y-3" aria-busy="true">
                            <p className="flex items-center gap-2 text-sm text-muted-foreground" role="status">
                                <Loader2 className="h-4 w-4 animate-spin text-primary" aria-hidden /> Carregando os {clientes > 0 ? `${clientes.toLocaleString("pt-BR")} ` : ""}clientes do público…
                            </p>
                            {Array.from({ length: 6 }, (_, index) => (
                                <Skeleton key={index} shape="rect" className="h-12" />
                            ))}
                        </div>
                    ) : query.isError ? (
                        <div className="space-y-2 rounded-md border border-destructive/30 p-3 text-sm text-destructive" role="alert">
                            <p>Não foi possível carregar os clientes do público.</p>
                            <Button size="sm" onClick={() => void query.refetch()}>
                                Tentar novamente
                            </Button>
                        </div>
                    ) : rows.length === 0 ? (
                        <EmptyState icon={Users} title={busca ? "Nenhum cliente encontrado com esta busca." : "Nenhum cliente no público."} actionLabel={busca ? "Limpar busca" : undefined} onAction={busca ? () => setBusca("") : undefined} className="py-8" />
                    ) : (
                        <InfiniteRowList
                            items={rows}
                            getKey={(row) => row.id}
                            rowHeight={56}
                            hasMore={false}
                            isFetchingMore={false}
                            onLoadMore={noop}
                            className={cn("max-h-[calc(100vh-280px)] transition-opacity", refreshing && "opacity-60")}
                            renderRow={(row) => <ClientRow row={row} removed={removed.has(row.id)} onToggle={onToggle} />}
                        />
                    )}
                </div>
                <div className="flex flex-wrap items-center justify-between gap-2 border-t pt-3 text-sm">
                    <span className="text-xs text-muted-foreground">{total > 0 && `Mostrando ${rows.length.toLocaleString("pt-BR")} de ${total.toLocaleString("pt-BR")}`}</span>
                    <AnimatePresence initial={false}>
                        {excluidos.length > 0 && (
                            <motion.div key="tirados" initial={reduce ? false : { opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }} exit={reduce ? undefined : { opacity: 0, y: 8 }} transition={{ duration: 0.2 }} className="flex items-center gap-3">
                                <span className="tabular-nums">
                                    {excluidos.length.toLocaleString("pt-BR")} tirado{excluidos.length === 1 ? "" : "s"} à mão
                                </span>
                                {onUndo && (
                                    <Button appearance="subtle" size="sm" iconBefore="rotate-ccw" onClick={onUndo}>
                                        Desfazer
                                    </Button>
                                )}
                            </motion.div>
                        )}
                    </AnimatePresence>
                </div>
            </div>
        </Drawer>
    )
}

function ClientRow({ row, removed, onToggle }: { row: AudienceClientRowDto; removed: boolean; onToggle?: (clientId: string) => void }) {
    const name = row.nomeFantasia || row.razaoSocial
    return (
        <div className={cn(GRID, "h-14 border-b text-sm transition-opacity", removed && "opacity-60")}>
            <Checkbox label={removed ? `Devolver ${name} ao público` : `Tirar ${name} do público`} isLabelHidden checked={!removed} onCheckedChange={() => onToggle?.(row.id)} disabled={!onToggle} />
            <span className={cn("min-w-0", removed && "line-through")}>
                <span className="block truncate font-medium">{name}</span>
                <span className="block truncate text-xs text-muted-foreground">{[row.cidade, row.uf].filter(Boolean).join(" · ") || "Sem cidade"}</span>
            </span>
            <span>
                <span className={cn("inline-block truncate rounded-md px-2 py-0.5 text-xs font-medium", SITUATION_BADGE[row.situacao])}>{row.situacao === "sem_compra" ? "Sem compra" : PURCHASE_STATUS_LABELS[row.situacao]}</span>
            </span>
            <span className={cn("truncate font-mono text-xs tabular-nums", removed && "line-through")}>{row.ultimaCompra ? format(parseISO(row.ultimaCompra), "dd/MM/yyyy") : "—"}</span>
            <span className={cn("truncate font-mono text-xs tabular-nums", removed && "line-through")}>{row.faturamento12m ? moneyShort(row.faturamento12m) : "—"}</span>
            <span className={cn("truncate text-xs text-muted-foreground", removed && "line-through")}>{row.vendedor?.nome ?? "Sem vendedor"}</span>
        </div>
    )
}
