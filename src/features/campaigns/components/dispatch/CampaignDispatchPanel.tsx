"use client"

import Link from "next/link"
import { format, formatDistanceToNow } from "date-fns"
import { ptBR } from "date-fns/locale"
import { Clock, Send } from "lucide-react"
import { Button } from "@/components/zaturno/button"
import { useCompanySlug } from "@/features/companies/hooks/useCompanySlug"
import { usePermissions } from "@/features/users/hooks/usePermissions"
import { useRefreshCampaign } from "../../hooks/useCampaignDispatch"
import type { CampaignDetailDto } from "../../types"
import { DispatchMessageCard } from "./DispatchMessageCard"
import { CampaignCostCard } from "./CampaignCostCard"
import { DispatchMetrics } from "./DispatchMetrics"
import { DispatchNotices } from "./DispatchNotices"

const full = (iso: string) => format(new Date(iso), "dd/MM/yyyy HH:mm", { locale: ptBR })

function DateItem({ label, iso }: { label: string; iso: string | null }) {
    return (
        <div className="min-w-0">
            <dt className="text-[10px] font-bold uppercase tracking-wider text-muted-foreground">{label}</dt>
            <dd className="text-sm tabular-nums">{iso ? full(iso) : "—"}</dd>
        </div>
    )
}

/**
 * Disparo no detalhe da campanha aprovada: datas, avisos do motor de disparo (pausa com motivo,
 * limitação pela Meta, aviso do número), progresso, mensagem e os atalhos "Ver clientes"
 * (`campaigns.clients`) e "Ver envios". Com `dashboard.campaigns.costs`, o custo real da Meta fica ao lado da
 * mensagem (ZC-37).
 */
export function CampaignDispatchPanel({ campaign }: { campaign: CampaignDetailDto }) {
    const slug = useCompanySlug()
    const { can } = usePermissions()
    const refresh = useRefreshCampaign()
    const d = campaign.disparo
    if (!d.publicada) return null
    return (
        <section className="space-y-5 rounded-md border bg-card p-6 shadow-sm" aria-label="Disparo pelo WhatsApp">
            <div className="flex flex-wrap items-start justify-between gap-3">
                <div className="space-y-1">
                    <h2 className="flex items-center gap-2 text-base font-semibold">
                        <Send className="h-4 w-4 text-primary" aria-hidden /> Disparo pelo WhatsApp
                    </h2>
                    {d.atualizadoEm && (
                        <p className="flex items-center gap-1 text-xs text-muted-foreground" title={full(d.atualizadoEm)}>
                            <Clock className="h-3 w-3" aria-hidden /> Atualizado {formatDistanceToNow(new Date(d.atualizadoEm), { locale: ptBR, addSuffix: true })}
                        </p>
                    )}
                </div>
                <div className="flex flex-wrap items-center gap-2">
                    <Button size="sm" iconBefore="refresh-cw" isLoading={refresh.isPending} loadingLabel="Atualizando" onClick={() => refresh.mutate(campaign.id)}>
                        Atualizar
                    </Button>
                    {can("campaigns.clients") && (
                        <Button asChild size="sm" iconBefore="users">
                            <Link href={`/${slug}/campanhas/${campaign.id}/clientes`}>Ver clientes</Link>
                        </Button>
                    )}
                    <Button asChild size="sm" appearance="primary" iconBefore="list-checks">
                        <Link href={`/${slug}/campanhas/${campaign.id}/envios`}>Ver envios</Link>
                    </Button>
                </div>
            </div>

            <dl className="grid grid-cols-2 gap-4 rounded-md border bg-muted/30 p-3 sm:grid-cols-3">
                <DateItem label="Início" iso={d.iniciadoEm} />
                {d.concluidoEm ? <DateItem label="Encerrado em" iso={d.concluidoEm} /> : <DateItem label="Término previsto" iso={campaign.terminoPrevisto} />}
                <div className="min-w-0">
                    <dt className="text-[10px] font-bold uppercase tracking-wider text-muted-foreground">Ritmo</dt>
                    <dd className="text-sm tabular-nums">
                        {campaign.input.agenda.porMinuto} msg/min · {campaign.input.agenda.janela.de}–{campaign.input.agenda.janela.ate}
                    </dd>
                </div>
            </dl>

            <DispatchNotices dispatch={d} canResume={can("campaigns.dispatch")} />

            {d.progresso ? (
                <DispatchMetrics progress={d.progresso} leads={d.leads} />
            ) : (
                <p className="flex items-center gap-1.5 rounded-md border border-dashed p-4 text-sm text-muted-foreground">
                    <Clock className="h-4 w-4" aria-hidden /> Agendada: o progresso aparece quando o disparo começar.
                </p>
            )}

            {can("dashboard.campaigns.costs") ? (
                <div className="grid items-start gap-4 lg:grid-cols-2">
                    <DispatchMessageCard campaign={campaign} />
                    <CampaignCostCard campaignId={campaign.id} />
                </div>
            ) : (
                <DispatchMessageCard campaign={campaign} />
            )}
            {d.motivoConclusao && <p className="text-sm text-muted-foreground">{d.motivoConclusao}</p>}
        </section>
    )
}
