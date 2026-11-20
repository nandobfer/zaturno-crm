"use client"

import { motion } from "framer-motion"
import { AlertTriangle, Clock, Megaphone, PauseCircle } from "lucide-react"
import { AnimatedNumber } from "@/components/motion/AnimatedNumber"
import { listContainer, listItem } from "@/components/motion/presets"
import { CampaignStatusPill } from "@/features/campaigns/components/list/CampaignStatusPill"
import type { CampaignStatus } from "@/features/campaigns/constants"
import { CAMPAIGN_STATUS_LABEL } from "@/features/campaigns/constants"
import type { DashboardFilters } from "../hooks/useDashboardFilters"
import { useDashboardCampaigns } from "../hooks/useDashboardCampaigns"
import type { CampaignsDashboardDto } from "../types"
import { CampaignsComparisonTable } from "./CampaignsComparisonTable"
import { BarsChart, LollipopChart, ProgressRing } from "./charts"
import { Section, SectionEmpty, TabContent } from "./TabContent"

/** Cor de cada situação nos gráficos (mesmas cores das pílulas de status). */
const STATUS_COLOR: Record<string, string> = {
    em_disparo: "#10b981",
    agendada: "#0ea5e9",
    pausada: "#f97316",
    ativa: "#0284c7",
    concluida: "#94a3b8",
    abortada: "#ef4444",
}
const statusLabel = (status: string) => CAMPAIGN_STATUS_LABEL[status as CampaignStatus] ?? status

/** "Campanhas" (FR-069): progresso das ativas, convertido e resposta por campanha e o comparativo. */
export function CampaignsTab({ filters }: { filters: DashboardFilters }) {
    const query = useDashboardCampaigns(filters)
    return (
        <TabContent
            query={query}
            label="as campanhas"
            isEmpty={(data) => data.tabela.length === 0 && data.ativas.length === 0}
            empty={{ icon: Megaphone, title: "Nenhuma campanha no período", description: "Crie uma campanha ou amplie o período para ver os números." }}
        >
            {(data) => <CampaignsContent data={data} />}
        </TabContent>
    )
}

function ActiveCampaign({ campaign }: { campaign: CampaignsDashboardDto["ativas"][number] }) {
    const p = campaign.progresso
    return (
        <motion.li variants={listItem} className="flex gap-3 rounded-lg border p-3 transition-colors hover:bg-muted/40">
            {p ? (
                <ProgressRing done={p.enviados} total={p.total} label={`Disparo de ${campaign.codigo}`} details={[["entregues", p.entregues], ["respostas", p.respostas], ["falhas", p.falhas]]} />
            ) : (
                <div className="grid h-14 w-14 shrink-0 place-items-center rounded-full border-2 border-dashed text-muted-foreground" title="Aguardando o início do disparo">
                    <Clock className="h-5 w-5" aria-hidden />
                </div>
            )}
            <div className="min-w-0 flex-1 space-y-1">
                <div className="flex items-center justify-between gap-2 text-xs">
                    <span className="min-w-0 truncate font-medium" title={`${campaign.codigo} · ${campaign.nome}`}>
                        <span className="text-muted-foreground">{campaign.codigo}</span> · {campaign.nome}
                    </span>
                    <CampaignStatusPill status={campaign.status as CampaignStatus} />
                </div>
                {p ? (
                    <p className="text-[11px] tabular-nums text-muted-foreground">
                        <AnimatedNumber value={p.enviados} /> de <AnimatedNumber value={p.total} /> enviados · <AnimatedNumber value={p.entregues} /> entregues · <AnimatedNumber value={p.respostas} /> respostas
                        {p.falhas > 0 && (
                            <span className="text-red-700 dark:text-red-400">
                                {" "}
                                · <AnimatedNumber value={p.falhas} /> falhas
                            </span>
                        )}
                    </p>
                ) : (
                    <p className="text-[11px] text-muted-foreground">Aguardando o início do disparo.</p>
                )}
                {campaign.pausa && (
                    <p className="flex items-center gap-1 text-[11px] text-amber-700 dark:text-amber-400">
                        <PauseCircle className="h-3 w-3 shrink-0" aria-hidden /> {campaign.pausa}
                    </p>
                )}
                {campaign.limitacao && (
                    <p className="flex items-center gap-1 text-[11px] text-amber-700 dark:text-amber-400">
                        <AlertTriangle className="h-3 w-3 shrink-0" aria-hidden /> {campaign.limitacao}
                    </p>
                )}
            </div>
        </motion.li>
    )
}

function CampaignsContent({ data }: { data: CampaignsDashboardDto }) {
    const rows = data.tabela
    return (
        <div className="space-y-3">
            <Section title="Acompanhamento dos disparos" description="Agendadas, em envio e pausadas." info="Estado atual, independente do período. Passe o mouse no anel para ver entregues, respostas e falhas.">
                {data.ativas.length === 0 ? (
                    <SectionEmpty>Nenhuma campanha agendada, em envio ou pausada.</SectionEmpty>
                ) : (
                    <motion.ul variants={listContainer} initial="hidden" animate="visible" className="grid gap-2 md:grid-cols-2 xl:grid-cols-3">
                        {data.ativas.map((campaign) => (
                            <ActiveCampaign key={campaign.id} campaign={campaign} />
                        ))}
                    </motion.ul>
                )}
            </Section>
            {rows.length > 0 && (
                <>
                    <div className="grid gap-3 lg:grid-cols-2">
                        <Section title="Convertido por campanha" description="Cotações aceitas dos leads convertidos." info="A cor da coluna é a situação da campanha.">
                            <BarsChart
                                label="Convertido por campanha"
                                format="brl"
                                showValues
                                series={[{ key: "convertido", label: "Convertido" }]}
                                data={rows.map((row) => ({ id: row.id, label: row.codigo, values: { convertido: row.convertido }, color: STATUS_COLOR[row.status], hint: `${row.nome} · ${statusLabel(row.status)}` }))}
                            />
                        </Section>
                        <Section title="Taxa de resposta" description="Respostas sobre os enviados, comparadas entre as campanhas.">
                            <LollipopChart
                                label="Taxa de resposta por campanha"
                                data={rows.map((row) => ({ id: row.id, label: row.codigo, value: row.taxaResposta, hint: `${row.nome} · ${row.disparos.toLocaleString("pt-BR")} disparos` }))}
                            />
                        </Section>
                    </div>
                    <Section title="Comparativo por campanha">
                        <CampaignsComparisonTable data={data} />
                    </Section>
                </>
            )}
        </div>
    )
}
