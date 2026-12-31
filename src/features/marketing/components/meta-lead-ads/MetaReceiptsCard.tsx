"use client"

import { useState } from "react"
import { format } from "date-fns"
import { ptBR } from "date-fns/locale"
import { AnimatePresence, motion } from "framer-motion"
import { Inbox, RotateCcw } from "lucide-react"
import { toast } from "sonner"
import { listItem } from "@/components/motion/presets"
import { ErrorState } from "@/components/feedback/ErrorState"
import { OptionTabs } from "@/components/crm/option-tabs"
import { ListPagination } from "@/components/ui/list-pagination"
import { Button } from "@/components/zaturno/button"
import { Card } from "@/components/zaturno/card"
import { EmptyState } from "@/components/zaturno/empty-state"
import { Lozenge } from "@/components/zaturno/lozenge"
import { Skeleton } from "@/components/zaturno/skeleton"
import { apiErrorMessage } from "@/lib/api"
import { guideTarget } from "@/features/guides/catalog/targets"
import { useMetaReceipts, useRetryReceipt } from "../../hooks/useMetaLeadAds"
import type { ReceiptState } from "../../meta-lead-ads/constants"
import type { MetaReceiptDto } from "../../meta-lead-ads/types"

const when = (iso: string) => format(new Date(iso), "dd/MM/yyyy HH:mm", { locale: ptBR })
const VIEWS = [
    { value: "todos", label: "Todos" },
    { value: "pendentes", label: "Precisam de atenção" },
] as const
type View = (typeof VIEWS)[number]["value"]

const appearance = (estado: ReceiptState) => (estado === "vinculado" ? "success" : ["recebido", "processando"].includes(estado) ? "information" : ["opt_out", "expirado", "cancelado"].includes(estado) ? "neutral" : "warning")

export function MetaReceiptsCard() {
    const [view, setView] = useState<View>("todos")
    const [page, setPage] = useState(1)
    const receipts = useMetaReceipts({ page, estado: "", pendentes: view === "pendentes" })
    return (
        <Card icon={<Inbox />} title="Recebimentos" description="O que aconteceu com cada envio, sem mostrar as respostas da pessoa." {...guideTarget("marketing.meta-recebimentos")}>
            <div className="space-y-3">
                <OptionTabs
                    aria-label="Recebimentos mostrados"
                    options={VIEWS}
                    value={view}
                    onChange={(next) => {
                        setView(next)
                        setPage(1)
                    }}
                />
                {receipts.isLoading ? (
                    <Skeleton shape="rect" height="8rem" />
                ) : receipts.isError || !receipts.data ? (
                    <ErrorState title="Não foi possível carregar os recebimentos" description={apiErrorMessage(receipts.error, "Tente novamente.")} onRetry={() => void receipts.refetch()} />
                ) : receipts.data.itens.length === 0 ? (
                    <EmptyState icon="clipboard-list" title={view === "pendentes" ? "Nada precisa de atenção" : "Nenhum envio recebido"} description={view === "pendentes" ? "Todos os envios foram resolvidos." : "Os envios aparecem aqui depois que um formulário é ativado."} />
                ) : (
                    <>
                        <ul className="space-y-2" aria-label="Recebimentos">
                            <AnimatePresence mode="popLayout" initial={false}>
                                {receipts.data.itens.map((item) => (
                                    <motion.li key={item.id} variants={listItem} initial="hidden" animate="visible" exit="exit">
                                        <ReceiptRow receipt={item} />
                                    </motion.li>
                                ))}
                            </AnimatePresence>
                        </ul>
                        {receipts.data.total > receipts.data.limit && <ListPagination page={page} pageSize={receipts.data.limit} total={receipts.data.total} onPageChange={setPage} />}
                    </>
                )}
            </div>
        </Card>
    )
}

function ReceiptRow({ receipt }: { receipt: MetaReceiptDto }) {
    const retry = useRetryReceipt()
    const outcome = receipt.estado === "vinculado" ? (receipt.criado ? "Oportunidade criada" : "Oportunidade em andamento reaproveitada") : null
    return (
        <article className="space-y-2 rounded-lg border p-3 text-sm" aria-label={`${receipt.formularioNome}, ${when(receipt.recebidaEm)}`}>
            <div className="flex flex-wrap items-start justify-between gap-2">
                <div className="min-w-0">
                    {receipt.estado === "vinculado" && <p className="select-all text-xs text-muted-foreground">Recebimento: {receipt.id}</p>}
                    <p className="font-medium wrap-anywhere">{receipt.formularioNome}</p>
                    <p className="text-xs text-muted-foreground">
                        {when(receipt.recebidaEm)}
                        {outcome ? ` · ${outcome}` : ""}
                    </p>
                </div>
                <Lozenge appearance={appearance(receipt.estado)}>{receipt.estadoLabel}</Lozenge>
            </div>
            {receipt.explicacao && <p className="text-xs wrap-anywhere">{receipt.explicacao}</p>}
            {receipt.camposPendentes.length > 0 && <p className="text-xs text-muted-foreground wrap-anywhere">Campos: {receipt.camposPendentes.join(", ")}</p>}
            {receipt.podeRecuperar && (
                <div className="flex flex-wrap items-center justify-between gap-2">
                    <p className="text-xs text-muted-foreground">{receipt.expiraEm ? `Recuperável até ${when(receipt.expiraEm)}` : ""}</p>
                    <Button
                        type="button"
                        size="sm"
                        appearance="subtle"
                        iconBefore={RotateCcw}
                        isLoading={retry.isPending}
                        onClick={() => retry.mutate(receipt.id, { onSuccess: () => void toast.success("Processando de novo"), onError: (error) => void toast.error(apiErrorMessage(error, "Não foi possível tentar de novo.")) })}
                    >
                        Tentar de novo
                    </Button>
                </div>
            )}
        </article>
    )
}
