"use client"

import { useState } from "react"
import { useRouter } from "next/navigation"
import { AnimatePresence, motion } from "framer-motion"
import { ClipboardCheck, XCircle } from "lucide-react"
import { EmptyState } from "@/components/feedback/EmptyState"
import { ErrorState } from "@/components/feedback/ErrorState"
import { Skeleton } from "@/components/ui/skeleton"
import { useCompanySlug } from "@/features/companies/hooks/useCompanySlug"
import { usePermissions } from "@/features/users/hooks/usePermissions"
import { usePending } from "../../hooks/usePortfolios"
import { portfoliosPath } from "../../hooks/usePortfoliosUrlState"
import { useDecideRequest } from "../../hooks/usePortfolioRequests"
import type { PortfolioRequestDto } from "../../types"
import { ReasonDialog } from "../ReasonDialog"
import { RequestList } from "./RequestList"
import { ReturnWarningList } from "./ReturnWarningList"

const fade = { initial: { opacity: 0 }, animate: { opacity: 1 }, exit: { opacity: 0 }, transition: { duration: 0.15 } }

/** Endereço do Bolsão filtrado para atender "Pedir mais clientes": filiais do vendedor e cidades pedidas. */
export function fulfillHref(slug: string, pedido: Pick<PortfolioRequestDto, "id" | "filialIds" | "cidades">): string {
    const params = new URLSearchParams({ pedido: pedido.id })
    if (pedido.filialIds.length) params.set("filial_bolsao", pedido.filialIds.join(","))
    if (pedido.cidades.length) params.set("cidade", pedido.cidades.join(","))
    return `${portfoliosPath(slug, "bolsao")}?${params.toString()}`
}

/** Aba Pendências da tela Carteiras (issue #88): pedidos aguardando e clientes perto de voltar ao Bolsão. */
export function PendingTab() {
    const router = useRouter()
    const slug = useCompanySlug()
    const { can } = usePermissions()
    const canDecide = can("portfolios.requests.decide")
    const pending = usePending()
    const decide = useDecideRequest()
    const [rejecting, setRejecting] = useState<PortfolioRequestDto | null>(null)
    const data = pending.data
    const state = pending.isLoading ? "loading" : pending.isError || !data ? "error" : data.pedidos.length === 0 && data.pertoDoBolsao.length === 0 ? "empty" : "list"

    return (
        <AnimatePresence mode="wait" initial={false}>
            <motion.div key={state} {...fade} className="flex flex-col gap-6">
                {state === "loading" && (
                    <div className="space-y-4" aria-busy="true" aria-label="Carregando as pendências">
                        <Skeleton className="h-40 w-full" />
                        <Skeleton className="h-40 w-full" />
                    </div>
                )}
                {state === "error" && <ErrorState title="Não foi possível carregar as pendências" onRetry={() => void pending.refetch()} />}
                {state === "empty" && (
                    <EmptyState
                        icon={ClipboardCheck}
                        title="Nenhuma pendência"
                        description={data?.devolucaoAtiva === false ? "Os pedidos de carteira dos vendedores aparecem aqui. A Devolução ao Bolsão está desligada." : "Os pedidos de carteira e os clientes perto de voltar ao Bolsão aparecem aqui."}
                    />
                )}
                {state === "list" && data && (
                    <>
                        {canDecide && (
                            <RequestList
                                pedidos={data.pedidos}
                                pendingId={decide.isPending ? (decide.variables?.request.id ?? null) : null}
                                onApprove={(request) => decide.mutate({ request, decisao: "aprovar" })}
                                onReject={setRejecting}
                                onFulfill={(request) => router.push(fulfillHref(slug, request))}
                            />
                        )}
                        <ReturnWarningList items={data.pertoDoBolsao} total={data.pertoDoBolsaoTotal} active={data.devolucaoAtiva} onOpen={(clientId) => router.push(`/${slug}/clientes/${clientId}`)} />
                    </>
                )}
                <ReasonDialog
                    open={rejecting !== null}
                    onOpenChange={(open) => !open && setRejecting(null)}
                    icon={<XCircle className="h-5 w-5 text-destructive" aria-hidden />}
                    title="Recusar pedido"
                    description={rejecting ? `${rejecting.solicitanteNome} vê o motivo da recusa no painel de pedidos.` : ""}
                    label="Motivo da recusa"
                    placeholder="Ex.: cliente está em negociação com o vendedor atual"
                    confirmLabel="Recusar pedido"
                    variant="destructive"
                    pending={decide.isPending}
                    onSubmit={async (motivo) => Boolean(rejecting && (await decide.mutateAsync({ request: rejecting, decisao: "recusar", input: { motivo } }).catch(() => null)))}
                />
            </motion.div>
        </AnimatePresence>
    )
}
