"use client"

import { useState } from "react"
import { AnimatePresence, motion } from "framer-motion"
import { History } from "lucide-react"
import { format } from "date-fns"
import { ptBR } from "date-fns/locale"
import { Button } from "@/components/zaturno/button"
import { ConfirmDialog } from "@/components/zaturno/confirm-dialog"
import { Lozenge, type StatusAppearance } from "@/components/zaturno/lozenge"
import { Skeleton } from "@/components/zaturno/skeleton"
import { EmptyState } from "@/components/feedback/EmptyState"
import { ErrorState } from "@/components/feedback/ErrorState"
import { useCancelPriceImport, usePriceImportHistory } from "../../hooks/usePriceImport"
import type { PriceImportHistoryDto, PriceImportSituation } from "../../types"
import { dayLabel, ufLabel } from "../../utils/price-groups"

const SITUATION: Record<PriceImportSituation, { label: string; appearance: StatusAppearance }> = {
    aplicada: { label: "Aplicada", appearance: "success" },
    agendada: { label: "Agendada", appearance: "warning" },
    cancelada: { label: "Cancelada", appearance: "neutral" },
}

/** Importações da tabela de preços (mais recentes primeiro); agendada pode ser cancelada antes da data. */
export function PriceImportHistory({ active }: { active: boolean }) {
    const { data, isLoading, isError, refetch } = usePriceImportHistory(active)
    const cancel = useCancelPriceImport()
    const [cancelling, setCancelling] = useState<PriceImportHistoryDto | null>(null)

    if (isLoading)
        return (
            <div aria-busy="true">
                <Skeleton shape="rect" className="h-40" />
            </div>
        )
    if (isError || !data) return <ErrorState title="Não foi possível carregar o histórico" onRetry={() => void refetch()} />
    if (data.length === 0) return <EmptyState icon={History} title="Nenhuma importação ainda" description="As tabelas de preços importadas aparecem aqui, com a data de início e as UFs." />

    return (
        <>
            <ul className="divide-y rounded-xl border" aria-label="Importações da tabela de preços">
                <AnimatePresence initial={false}>
                    {data.map((item) => (
                        <motion.li key={item.id} layout="position" initial={{ opacity: 0 }} animate={{ opacity: 1 }} className="flex flex-wrap items-center gap-3 px-4 py-3 text-sm">
                            <div className="min-w-0 flex-1">
                                <p className="flex flex-wrap items-center gap-2 font-medium">
                                    A partir de {dayLabel(item.vigenteDesde)}
                                    <Lozenge appearance={SITUATION[item.situacao].appearance}>{SITUATION[item.situacao].label}</Lozenge>
                                </p>
                                <p className="truncate text-xs text-muted-foreground" title={item.arquivoNome}>
                                    {item.ufs.map(ufLabel).join(", ")} · {item.arquivoNome || "planilha"} · {item.usuario || "—"} em {format(new Date(item.criadoEm), "dd/MM/yyyy HH:mm", { locale: ptBR })}
                                </p>
                                <p className="text-xs text-muted-foreground">
                                    {item.totais.novas} novos · {item.totais.atualizadas} alterados · {item.totais.semAlteracao} sem alteração · {item.totais.erros} com erro
                                </p>
                            </div>
                            {item.situacao === "agendada" && (
                                <Button size="sm" onClick={() => setCancelling(item)} disabled={cancel.isPending}>
                                    Cancelar importação
                                </Button>
                            )}
                        </motion.li>
                    ))}
                </AnimatePresence>
            </ul>

            <ConfirmDialog
                open={cancelling !== null}
                onOpenChange={(open) => !open && setCancelling(null)}
                title={`Cancelar a importação de ${cancelling ? dayLabel(cancelling.vigenteDesde) : ""}?`}
                description={`Os preços agendados por ela saem dos produtos (${cancelling?.ufs.map(ufLabel).join(", ") ?? ""}) e continua valendo a tabela atual. Preços gravados depois na tela do produto, para o mesmo dia, ficam.`}
                confirmLabel="Cancelar importação"
                cancelLabel="Voltar"
                // A Promise segura o diálogo aberto (com carregamento) até o servidor responder; com erro, ele fica aberto.
                onConfirm={() =>
                    new Promise<void>((resolve, reject) => {
                        if (!cancelling) return resolve()
                        cancel.mutate(cancelling.id, { onSuccess: () => resolve(), onError: reject })
                    })
                }
            />
        </>
    )
}
