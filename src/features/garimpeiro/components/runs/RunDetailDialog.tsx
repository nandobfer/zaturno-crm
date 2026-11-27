"use client"

import { format } from "date-fns"
import { ptBR } from "date-fns/locale"
import { motion } from "framer-motion"
import { CheckCircle2, XCircle } from "lucide-react"
import { Modal } from "@/components/zaturno/modal"
import { Skeleton } from "@/components/zaturno/skeleton"
import { ErrorState } from "@/components/feedback/ErrorState"
import { DISCARD_REASON_LABELS } from "../../constants"
import { useGarimpeiroRun, type RunsScope } from "../../hooks/useGarimpeiroRuns"
import { formatDuration, RunResultBadge, RunStatusBadge } from "./RunBadges"

const when = (iso: string | null) => (iso ? format(new Date(iso), "dd/MM/yyyy HH:mm", { locale: ptBR }) : "—")

/** Detalhe de uma execução: candidatas com a pontuação por critério (e a fonte), descartes, consumo e passos. */
export function RunDetailDialog({ scope, runId, onClose }: { scope: RunsScope; runId: string | null; onClose: () => void }) {
    const query = useGarimpeiroRun(scope, runId)
    const run = query.data
    return (
        <Modal open={runId !== null} onOpenChange={(open) => !open && onClose()} title="Execução do Agente Garimpeiro" icon="search" size="lg">
            {query.isLoading ? (
                <Skeleton shape="rect" height="16rem" />
            ) : query.isError || !run ? (
                <ErrorState title="Não foi possível carregar a execução" onRetry={() => void query.refetch()} />
            ) : (
                <div className="space-y-4 text-sm" data-testid="run-detail">
                    <div className="flex flex-wrap items-center gap-2">
                        <RunStatusBadge status={run.status} />
                        {run.resultado && <RunResultBadge resultado={run.resultado} />}
                        {run.empresa && <span className="text-subtle">{run.empresa.nome}</span>}
                        <span className="text-subtle">
                            {when(run.startedAt ?? run.queuedAt)} · {formatDuration(run.durationMs)}
                        </span>
                    </div>
                    {run.motivoRecusa && <p className="rounded-md border border-warning/40 bg-warning/5 p-3">{run.motivoRecusa}</p>}
                    {run.erro && <p className="rounded-md border border-danger/40 bg-danger/5 p-3 text-danger">{run.erro}</p>}
                    {run.resumo && <p className="text-subtle">{run.resumo}</p>}
                    {run.entregue && (
                        <p className="flex items-center gap-2 font-medium text-success">
                            <CheckCircle2 className="h-4 w-4" aria-hidden /> Entregue: {run.entregue.nome}
                        </p>
                    )}
                    <section className="space-y-2">
                        <h3 className="font-semibold">Candidatas avaliadas ({run.candidatas.length})</h3>
                        {run.candidatas.length === 0 && <p className="text-subtle">Nenhuma candidata avaliada nesta execução.</p>}
                        {run.candidatas.map((candidate, index) => (
                            <motion.div key={`${candidate.nome}-${index}`} initial={{ opacity: 0, y: 4 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.15, delay: Math.min(index, 8) * 0.02 }} className="space-y-1 rounded-md border border-default p-3">
                                <div className="flex flex-wrap items-center justify-between gap-2">
                                    <span className="font-medium">{candidate.nome}</span>
                                    <span className="tabular-nums text-subtle">
                                        {candidate.total} / mínima {candidate.minima}
                                    </span>
                                </div>
                                {candidate.site && <p className="truncate text-xs text-subtle">{candidate.site}</p>}
                                {candidate.pontuacao.length > 0 && (
                                    <ul className="space-y-0.5 text-xs">
                                        {candidate.pontuacao.map((item) => (
                                            <li key={item.criterioId} className="flex items-start gap-1.5">
                                                {item.atende ? <CheckCircle2 className="mt-0.5 h-3 w-3 shrink-0 text-success" aria-label="Atende" /> : <XCircle className="mt-0.5 h-3 w-3 shrink-0 text-subtle" aria-label="Não atende" />}
                                                <span>
                                                    {item.nome} ({item.peso}) · {item.fonte === "jev" ? "JEV" : "modelo"}
                                                    {item.justificativa && <span className="text-subtle"> — {item.justificativa}</span>}
                                                </span>
                                            </li>
                                        ))}
                                    </ul>
                                )}
                                {candidate.descarte && (
                                    <p className="text-xs text-warning">
                                        Descartada: {DISCARD_REASON_LABELS[candidate.descarte.motivo]}
                                        {candidate.descarte.motivoTexto && ` — "${candidate.descarte.motivoTexto}"`}
                                        {candidate.descarte.detalhe && ` — ${candidate.descarte.detalhe}`}
                                    </p>
                                )}
                            </motion.div>
                        ))}
                    </section>
                    <section className="grid grid-cols-2 gap-2 text-xs text-subtle sm:grid-cols-3">
                        <span>Buscas: {run.consumo.buscas}</span>
                        <span>Páginas lidas: {run.consumo.paginas}</span>
                        <span>Consultas ao JEV: {run.consumo.jev}</span>
                        <span>Tokens de entrada: {run.consumo.tokensEntrada.toLocaleString("pt-BR")}</span>
                        <span>Tokens de saída: {run.consumo.tokensSaida.toLocaleString("pt-BR")}</span>
                        <span>Custo da busca: US$ {run.consumo.custoBuscaUsd.toFixed(3)}</span>
                    </section>
                    {run.passos.length > 0 && (
                        <section className="space-y-1">
                            <h3 className="font-semibold">Passos</h3>
                            <ol className="max-h-64 space-y-0.5 overflow-y-auto text-xs">
                                {run.passos.map((step, index) => (
                                    <li key={index} className={step.tipo === "erro" ? "text-danger" : "text-subtle"}>
                                        {format(new Date(step.em), "HH:mm:ss")} · {step.rotulo}
                                        {step.detalhe && ` — ${step.detalhe}`}
                                    </li>
                                ))}
                            </ol>
                        </section>
                    )}
                </div>
            )}
        </Modal>
    )
}
