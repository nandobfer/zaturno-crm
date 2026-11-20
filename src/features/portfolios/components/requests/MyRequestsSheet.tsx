"use client"

import { AnimatePresence, motion } from "framer-motion"
import { format } from "date-fns"
import { ptBR } from "date-fns/locale"
import { Inbox } from "lucide-react"
import { Sheet, SheetContent, SheetDescription, SheetHeader, SheetTitle } from "@/components/ui/sheet"
import { Skeleton } from "@/components/ui/skeleton"
import { EmptyState } from "@/components/feedback/EmptyState"
import { ErrorState } from "@/components/feedback/ErrorState"
import { listItem } from "@/components/motion/presets"
import { usePermissions } from "@/features/users/hooks/usePermissions"
import type { PortfolioRequestDto } from "../../types"
import { useMyRequests } from "../../hooks/usePortfolioRequests"
import { RequestMoreForm } from "./RequestMoreForm"
import { RequestStatusBadge } from "./RequestStatusBadge"

const fade = { initial: { opacity: 0 }, animate: { opacity: 1 }, exit: { opacity: 0 }, transition: { duration: 0.15 } }

function RequestItem({ pedido }: { pedido: PortfolioRequestDto }) {
    const title = pedido.tipo === "cliente" ? (pedido.clienteNome ?? "Cliente") : pedido.quantidade ? `Mais ${pedido.quantidade} clientes` : "Mais clientes"
    return (
        <motion.li layout="position" variants={listItem} initial="hidden" animate="visible" exit="exit" className="space-y-1 py-3" data-testid="my-request">
            <div className="flex items-start justify-between gap-2">
                <p className="min-w-0 truncate text-sm font-medium">{title}</p>
                <RequestStatusBadge status={pedido.status} label={pedido.statusTexto} />
            </div>
            <p className="text-xs text-muted-foreground">
                {format(new Date(pedido.criadoEm), "dd/MM/yyyy", { locale: ptBR })}
                {pedido.cidades.length > 0 && ` · ${pedido.cidades.join(", ")}`}
            </p>
            <p className="text-xs">{pedido.motivo}</p>
            {pedido.status === "atendido" && (
                <p className="text-xs font-medium text-emerald-700 dark:text-emerald-400">
                    {pedido.clientesRecebidos === 1 ? "1 cliente recebido" : `${pedido.clientesRecebidos} clientes recebidos`}
                </p>
            )}
            {pedido.status === "recusado" && pedido.motivoRecusa && (
                <p className="rounded-md bg-red-50 px-2 py-1 text-xs text-red-700 dark:bg-red-950/30 dark:text-red-400">
                    Recusado{pedido.decididoPorNome ? ` por ${pedido.decididoPorNome}` : ""}: {pedido.motivoRecusa}
                </p>
            )}
        </motion.li>
    )
}

/**
 * Painel "Meus pedidos" (issue #88), aberto pelo "Pedir mais clientes" da Minha carteira: o formulário
 * (quando não há um pedido aguardando) e o acompanhamento de cada pedido, com o status.
 */
export function MyRequestsSheet({ open, onOpenChange }: { open: boolean; onOpenChange: (open: boolean) => void }) {
    const { can } = usePermissions()
    const requests = useMyRequests(open)
    const canRequestMore = can("clients.portfolio.request_more")
    const state = requests.isLoading ? "loading" : requests.isError || !requests.data ? "error" : "ready"

    return (
        <Sheet open={open} onOpenChange={onOpenChange}>
            <SheetContent className="w-full overflow-y-auto sm:max-w-lg">
                <SheetHeader className="space-y-1 text-left">
                    <SheetTitle className="text-lg">Pedir mais clientes</SheetTitle>
                    <SheetDescription>O pedido vai para o gerente das suas filiais. Acompanhe aqui a resposta.</SheetDescription>
                </SheetHeader>
                <AnimatePresence mode="wait" initial={false}>
                    <motion.div key={state} {...fade} className="mt-4 space-y-6">
                        {state === "loading" && (
                            <div className="space-y-3" aria-busy="true" aria-label="Carregando seus pedidos">
                                <Skeleton className="h-32 w-full" />
                                <Skeleton className="h-16 w-full" />
                            </div>
                        )}
                        {state === "error" && <ErrorState title="Não foi possível carregar seus pedidos" onRetry={() => void requests.refetch()} />}
                        {state === "ready" && requests.data && (
                            <>
                                <AnimatePresence mode="wait" initial={false}>
                                    {canRequestMore && !requests.data.aguardandoMais ? (
                                        <motion.section key="form" {...fade} className="rounded-md border bg-card p-4">
                                            <RequestMoreForm />
                                        </motion.section>
                                    ) : canRequestMore ? (
                                        <motion.p key="waiting" {...fade} className="rounded-md border border-amber-200 bg-amber-50 p-3 text-sm text-amber-800 dark:border-amber-900/50 dark:bg-amber-950/30 dark:text-amber-300">
                                            Você já tem um pedido aguardando resposta do gerente.
                                        </motion.p>
                                    ) : null}
                                </AnimatePresence>
                                <section aria-labelledby="my-requests-title">
                                    <h2 id="my-requests-title" className="text-sm font-semibold">
                                        Meus pedidos
                                    </h2>
                                    {requests.data.pedidos.length === 0 ? (
                                        <EmptyState icon={Inbox} title="Nenhum pedido ainda" description="Seus pedidos de clientes aparecem aqui com a resposta do gerente." />
                                    ) : (
                                        <motion.ul className="divide-y">
                                            <AnimatePresence initial={false}>
                                                {requests.data.pedidos.map((pedido) => (
                                                    <RequestItem key={pedido.id} pedido={pedido} />
                                                ))}
                                            </AnimatePresence>
                                        </motion.ul>
                                    )}
                                </section>
                            </>
                        )}
                    </motion.div>
                </AnimatePresence>
            </SheetContent>
        </Sheet>
    )
}
