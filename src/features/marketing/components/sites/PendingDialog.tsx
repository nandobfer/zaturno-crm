"use client"

import { useState } from "react"
import { AnimatePresence, motion } from "framer-motion"
import { Inbox } from "lucide-react"
import { toast } from "sonner"
import { ErrorState } from "@/components/feedback/ErrorState"
import { listItem } from "@/components/motion/presets"
import { Button } from "@/components/zaturno/button"
import { EmptyState } from "@/components/zaturno/empty-state"
import { Modal } from "@/components/zaturno/modal"
import { Skeleton } from "@/components/zaturno/skeleton"
import { apiErrorMessage } from "@/lib/api"
import { formatDateTime } from "@/features/funnel/utils/lead-table-columns"
import { ListPagination } from "@/components/ui/list-pagination"
import { usePermissions } from "@/features/users/hooks/usePermissions"
import { PENDING_PAGE_SIZE, usePendingSubmissions, useReprocessPending } from "../../hooks/useMarketingSites"
import type { MarketingSiteDto, PendingOutcomeDto, PendingSubmissionDto } from "../../sites/types"
import { PendingResolve } from "./PendingResolve"

export function announceOutcome(outcome: PendingOutcomeDto): void {
    if (outcome.situacao === "pendente") toast.warning(outcome.mensagem)
    else toast.success(outcome.mensagem)
}

/** Recebimentos com pendência de um site. */
export function PendingDialog({ site, onClose }: { site: MarketingSiteDto; onClose: () => void }) {
    const [page, setPage] = useState(1)
    const [selected, setSelected] = useState<PendingSubmissionDto | null>(null)
    const pending = usePendingSubmissions(site.id, page)
    const reprocess = useReprocessPending()
    const { can } = usePermissions()
    const canReprocess = can("marketing.configure") && can("funnel.create")
    const canOpen = canReprocess && can("clients.view") && can("clients.edit") && can("funnel.view")
    const items = pending.data?.data ?? []
    const total = pending.data?.pagination?.total ?? 0

    if (selected) return <PendingResolve item={selected} onBack={() => setSelected(null)} onClose={onClose} />
    return (
        <Modal open size="lg" onOpenChange={(open) => !open && onClose()} icon={Inbox} title="Recebimentos com pendência" description={`Envios de ${site.nome} que ainda não viraram oportunidade.`} footer={<Button type="button" onClick={onClose}>Fechar</Button>}>
            {pending.isLoading ? (
                <div className="space-y-3" aria-busy="true">
                    <Skeleton shape="rect" height="4rem" />
                    <Skeleton shape="rect" height="4rem" />
                </div>
            ) : pending.isError ? (
                <ErrorState title="Não foi possível carregar os recebimentos" description={apiErrorMessage(pending.error, "Tente novamente.")} onRetry={() => void pending.refetch()} />
            ) : items.length === 0 ? (
                <EmptyState icon="circle-check" title="Nenhuma pendência" description="Todos os envios foram processados." />
            ) : (
                <ul className="space-y-3" aria-label="Recebimentos com pendência">
                    <AnimatePresence mode="popLayout" initial={false}>
                        {items.map((item) => (
                            <motion.li key={item.id} variants={listItem} initial="hidden" animate="visible" exit="exit" className="flex flex-wrap items-center justify-between gap-3 rounded-lg border p-3 text-sm">
                                <div className="min-w-0 space-y-1">
                                    <p className="font-medium">{item.titulo}</p>
                                    <p className="text-subtle">{item.acao}</p>
                                    <p className="text-xs text-subtlest">
                                        {item.formularioNome} · recebido em {formatDateTime(item.recebidaEm)} · descartado em {formatDateTime(item.venceEm)}
                                    </p>
                                </div>
                                <div className="flex flex-wrap gap-2">
                                    {canReprocess && (
                                        <Button type="button" size="sm" isLoading={reprocess.isPending && reprocess.variables === item.id} onClick={() => reprocess.mutate(item.id, { onSuccess: announceOutcome, onError: (error) => toast.error(apiErrorMessage(error, "Não foi possível reprocessar.")) })}>
                                            Reprocessar
                                        </Button>
                                    )}
                                    {canOpen && (
                                        <Button type="button" size="sm" appearance="primary" onClick={() => setSelected(item)}>
                                            Resolver
                                        </Button>
                                    )}
                                </div>
                            </motion.li>
                        ))}
                    </AnimatePresence>
                </ul>
            )}
            {total > PENDING_PAGE_SIZE && <ListPagination page={page} pageSize={PENDING_PAGE_SIZE} total={total} onPageChange={setPage} />}
        </Modal>
    )
}
