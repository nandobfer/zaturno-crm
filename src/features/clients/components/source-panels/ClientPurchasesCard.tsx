"use client"

import { AnimatePresence, motion } from "framer-motion"
import { ShoppingBag, Wrench } from "lucide-react"
import { Button } from "@/components/zaturno/button"
import { Skeleton } from "@/components/zaturno/skeleton"
import { ErrorState } from "@/components/feedback/ErrorState"
import { apiErrorMessage } from "@/lib/api"
import { useClientPurchases, useClientPurchaseSummary } from "../../hooks/useClientPanels"
import type { ClientPurchaseLineDto } from "@/features/data-sources/panels/types"
import { formatDay, formatMoney, formatQuantity, type PanelCardProps } from "./panel-format"

const fade = { initial: { opacity: 0, y: 4 }, animate: { opacity: 1, y: 0 }, exit: { opacity: 0 }, transition: { duration: 0.18 } }

/** Histórico de compras do cliente na fonte (na hora): resumo de 12 meses, mais comprados e as últimas compras. */
export function ClientPurchasesCard({ clientId, fonte, legenda }: PanelCardProps) {
    const summary = useClientPurchaseSummary(clientId, true)
    const list = useClientPurchases(clientId, true)
    const items = list.data?.pages.flatMap((page) => page.itens) ?? []
    const loading = summary.isLoading || list.isLoading
    const error = summary.error ?? list.error
    const retry = () => {
        void summary.refetch()
        void list.refetch()
    }

    return (
        <section className="rounded-xl border p-4" aria-labelledby="client-purchases-title">
            <div className="mb-3 flex items-baseline justify-between gap-2">
                <h2 id="client-purchases-title" className="text-sm font-semibold">Histórico de compras</h2>
                <span className="text-[11px] text-muted-foreground">{legenda}</span>
            </div>
            <AnimatePresence mode="wait" initial={false}>
                {loading ? (
                    <motion.div key="loading" {...fade} className="space-y-2">
                        <Skeleton shape="rect" height="3.5rem" />
                        <Skeleton shape="rect" height="6rem" />
                    </motion.div>
                ) : error ? (
                    <motion.div key="error" {...fade}>
                        <ErrorState title="Não foi possível carregar as compras" description={apiErrorMessage(error, "Tente de novo em alguns minutos.")} onRetry={retry} />
                    </motion.div>
                ) : !summary.data?.vinculado ? (
                    <motion.p key="unlinked" {...fade} className="text-xs text-muted-foreground">
                        Este cliente não veio do {fonte} (cadastro ou planilha): o histórico aparece para clientes sincronizados.
                    </motion.p>
                ) : (
                    <motion.div key="content" {...fade} className="space-y-4">
                        <div className="grid grid-cols-3 gap-2 text-center">
                            <Stat label={`Total em ${summary.data.meses} meses`} value={formatMoney(summary.data.total)} />
                            <Stat label="Notas" value={formatQuantity(summary.data.notas)} />
                            {/* Sem compra nos 12 meses do resumo, a mais recente da lista (24 meses, mais nova primeiro): não diz "—" acima de uma compra listada. */}
                            <Stat label="Última compra" value={formatDay(summary.data.ultimaCompra ?? items[0]?.data ?? null)} />
                        </div>
                        {summary.data.maisComprados.length > 0 && (
                            <div>
                                <h3 className="mb-1.5 text-xs font-semibold text-muted-foreground">O que mais compra ({summary.data.meses} meses)</h3>
                                <ul className="space-y-1">
                                    {summary.data.maisComprados.map((item) => (
                                        <li key={item.codigo} className="flex items-baseline justify-between gap-2 text-xs">
                                            <span className="min-w-0 truncate" title={item.descricao}>
                                                <span className="font-mono text-muted-foreground">{item.codigo}</span> · {item.descricao}
                                            </span>
                                            <span className="shrink-0 tabular-nums">{formatQuantity(item.quantidade)} un</span>
                                        </li>
                                    ))}
                                </ul>
                            </div>
                        )}
                        <div>
                            <h3 className="mb-1.5 text-xs font-semibold text-muted-foreground">Últimas compras (24 meses)</h3>
                            {items.length === 0 ? (
                                <p className="text-xs text-muted-foreground">Nenhuma compra nos últimos 24 meses nas lojas da empresa.</p>
                            ) : (
                                <ul className="divide-y text-xs">
                                    <AnimatePresence initial={false}>
                                        {items.map((item, index) => (
                                            <motion.li key={`${item.loja}-${item.nota}-${item.tipo}-${item.codigo}-${index}`} {...fade}>
                                                <PurchaseLine item={item} />
                                            </motion.li>
                                        ))}
                                    </AnimatePresence>
                                </ul>
                            )}
                            {list.hasNextPage && (
                                <Button appearance="subtle" size="sm" fullWidth className="mt-2" isLoading={list.isFetchingNextPage} onClick={() => void list.fetchNextPage()}>
                                    Carregar mais
                                </Button>
                            )}
                        </div>
                    </motion.div>
                )}
            </AnimatePresence>
        </section>
    )
}

function Stat({ label, value }: { label: string; value: string }) {
    return (
        <div className="rounded-lg bg-muted/50 px-2 py-2">
            <p className="text-[10px] uppercase tracking-wide text-muted-foreground">{label}</p>
            <p className="text-sm font-semibold tabular-nums">{value}</p>
        </div>
    )
}

function PurchaseLine({ item }: { item: ClientPurchaseLineDto }) {
    const Icon = item.tipo === "servico" ? Wrench : ShoppingBag
    return (
        <div className="flex items-start gap-2 py-1.5">
            <Icon className="mt-0.5 h-3.5 w-3.5 shrink-0 text-muted-foreground" aria-label={item.tipo === "servico" ? "Serviço" : "Item"} />
            <div className="min-w-0 flex-1">
                <p className="truncate" title={item.descricao}>
                    {item.codigoFabricante && <span className="font-mono text-muted-foreground">{item.codigoFabricante} · </span>}
                    {item.descricao}
                </p>
                <p className="text-[11px] text-muted-foreground">
                    {formatDay(item.data)} · {item.filial ?? `Loja ${item.loja}`} · NF {item.nota}
                </p>
            </div>
            <div className="shrink-0 text-right tabular-nums">
                <p>{formatMoney(item.valor)}</p>
                <p className="text-[11px] text-muted-foreground">{formatQuantity(item.quantidade)} un</p>
            </div>
        </div>
    )
}
