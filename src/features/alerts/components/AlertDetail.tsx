"use client"

import Link from "next/link"
import { ArrowUpRight } from "lucide-react"
import { format } from "date-fns"
import { ptBR } from "date-fns/locale"
import { Button } from "@/components/zaturno/button"
import { Lozenge, type StatusAppearance } from "@/components/zaturno/lozenge"
import { Timeline } from "@/components/zaturno/timeline"
import { ALERT_BAND_APPEARANCE, ALERT_BULK_IGNORED_LABEL, ALERT_HISTORY_LABELS, type AlertHistoryType } from "../constants"
import type { AlertDto } from "../types"
import { alertSituation } from "../utils/alert-display"

const dateTime = (value: string) => format(new Date(value), "dd/MM/yyyy 'às' HH:mm", { locale: ptBR })
/** O Timeline lê a data sem fuso: manda a hora local, senão mostraria a hora UTC. */
const localIso = (value: string) => format(new Date(value), "yyyy-MM-dd'T'HH:mm")

const HISTORY_APPEARANCE: Record<AlertHistoryType, StatusAppearance> = { criado: "information", reaberto: "warning", fechou_sozinho: "success", resolvido: "success", ignorado: "neutral" }

interface AlertDetailProps {
    alert: AlertDto
    canAct: boolean
    busy: boolean
    onResolve: () => void
    onIgnore: () => void
}

/** Detalhe do alerta: por que apareceu, quando fecha sozinho, o registro, as ações e o histórico. */
export function AlertDetail({ alert, canAct, busy, onResolve, onIgnore }: AlertDetailProps) {
    const open = alert.status === "aberto"
    const closedBy = alert.fechamento
    return (
        <article aria-labelledby="alerta-titulo" className="flex flex-col" data-testid="alert-detail">
            {/* Compacto: o tipo fica só no selo (era repetido numa coluna) e responsável e data numa linha. */}
            <header className="flex flex-col gap-100 border-b border-default px-300 py-200">
                <div className="flex flex-wrap items-center gap-100">
                    <Lozenge appearance={ALERT_BAND_APPEARANCE[alert.faixa]}>{alert.tipoLabel}</Lozenge>
                    <span className="text-body-small text-subtlest">{alertSituation(alert)}</span>
                </div>
                <h2 id="alerta-titulo" className="text-heading-small text-default">
                    {alert.titulo}
                </h2>
                <dl className="flex flex-wrap gap-x-300 gap-y-050 text-body-small">
                    <div className="flex gap-050">
                        <dt className="text-subtlest">Responsável</dt>
                        <dd className="font-medium text-default">{alert.responsavelNome ?? "Sem responsável"}</dd>
                    </div>
                    <div className="flex gap-050">
                        <dt className="text-subtlest">Problema desde</dt>
                        <dd className="font-medium text-default">{dateTime(alert.problemaDesde)}</dd>
                    </div>
                </dl>
            </header>
            <div className="flex flex-col gap-250 px-300 py-250">
                <div className="flex flex-col gap-100 rounded-200 bg-surface-sunken px-200 py-150">
                    <h3 className="text-eyebrow text-subtlest uppercase">Por que apareceu</h3>
                    <p className="text-body text-default">{alert.porque}</p>
                    {open || !closedBy ? (
                        <>
                            <h3 className="mt-050 text-eyebrow text-subtlest uppercase">{alert.fechaTitulo}</h3>
                            <p className="text-body text-default">{alert.fechaQuando}</p>
                        </>
                    ) : (
                        <>
                            <h3 className="mt-050 text-eyebrow text-subtlest uppercase">{alert.status === "ignorado" ? "Ignorado por" : "Resolvido por"}</h3>
                            <p className="text-body text-default">
                                {closedBy.porNome}
                                {closedBy.emLote && ", em lote,"} em {dateTime(closedBy.em)}
                                {closedBy.motivoLabel && ` · ${closedBy.motivoLabel}`}
                                {closedBy.detalhe && ` — ${closedBy.detalhe}`}
                            </p>
                        </>
                    )}
                </div>
                <div className="flex flex-wrap gap-100">
                    <Button asChild appearance="primary" iconAfter={ArrowUpRight}>
                        <Link href={alert.ref.href}>{alert.ref.acao}</Link>
                    </Button>
                    {open && canAct && (
                        <>
                            <Button iconBefore="check" onClick={onResolve} isLoading={busy}>
                                Marcar como resolvido
                            </Button>
                            {alert.ignoravel && (
                                <Button iconBefore="eye-off" appearance="subtle" onClick={onIgnore} disabled={busy}>
                                    Ignorar
                                </Button>
                            )}
                        </>
                    )}
                </div>
                <section aria-label="Histórico" className="flex flex-col gap-100">
                    <h3 className="text-eyebrow text-subtlest uppercase">Histórico</h3>
                    <Timeline
                        label="Histórico do alerta"
                        events={[...alert.historico].reverse().map((entry, index) => ({
                            id: `${entry.tipo}-${entry.em}-${index}`,
                            title: entry.emLote ? ALERT_BULK_IGNORED_LABEL : ALERT_HISTORY_LABELS[entry.tipo],
                            date: localIso(entry.em),
                            actor: entry.porNome,
                            appearance: HISTORY_APPEARANCE[entry.tipo],
                            description: [entry.motivoLabel, entry.detalhe].filter(Boolean).join(" — ") || undefined,
                        }))}
                    />
                </section>
            </div>
        </article>
    )
}
