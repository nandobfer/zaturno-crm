"use client"

import Link from "next/link"
import { motion } from "framer-motion"
import { formatDistanceToNow } from "date-fns"
import { ptBR } from "date-fns/locale"
import { ChevronRight, Flame, MessageSquare, UserPlus } from "lucide-react"
import { listContainer, listItem } from "@/components/motion/presets"
import { useCompanySlug } from "@/features/companies/hooks/useCompanySlug"
import { QUEUE_PRIORITY } from "@/features/conversations/utils/queues"
import { NEXT_ACTION_REASON, QUEUE_LABEL } from "../constants"
import type { DashboardFilters } from "../hooks/useDashboardFilters"
import { useMyDay } from "../hooks/useMyDay"
import type { MyDayDto } from "../types"
import { chartColor, DonutChart } from "./charts"
import { IndicatorCard } from "./IndicatorCard"
import { Section, TabContent } from "./TabContent"

const ago = (value: string | null) => (value ? formatDistanceToNow(new Date(value), { addSuffix: true, locale: ptBR }) : null)
const row = "flex items-center gap-2 rounded px-2 py-1.5 text-xs transition-colors hover:bg-muted"

/** Aba "Minhas filas" (FR-064; antes "Meu dia"): filas com destaque das críticas, próximas ações, leads quentes e recém-atribuídos. */
export function MyDayTab({ filters }: { filters: DashboardFilters }) {
    const query = useMyDay(filters)
    return <TabContent query={query} label="as suas filas">{(data) => <MyDayContent data={data} />}</TabContent>
}

function MyDayContent({ data }: { data: MyDayDto }) {
    const slug = useCompanySlug()
    const critical = new Set(data.criticas)
    return (
        <div className="space-y-3">
            <div className="grid grid-cols-2 gap-2.5 md:grid-cols-4 xl:grid-cols-7" aria-label="Filas de atendimento" role="list">
                {QUEUE_PRIORITY.map((flag) => (
                    <div role="listitem" key={flag}>
                        <IndicatorCard title={QUEUE_LABEL[flag]} value={data.filas[flag] ?? 0} critical={critical.has(flag) && (data.filas[flag] ?? 0) > 0} />
                    </div>
                ))}
            </div>
            <div className="grid gap-3 lg:grid-cols-3">
                <Section title="Minhas conversas por fila" description="Onde está o trabalho de hoje." info="Cada conversa conta na fila mais urgente. Filas críticas com conversas ficam em negrito na legenda.">
                    <DonutChart
                        label="Minhas conversas por fila"
                        centerLabel="conversas"
                        highlight={data.criticas}
                        slices={QUEUE_PRIORITY.map((flag, index) => ({ id: flag, label: QUEUE_LABEL[flag], value: data.filas[flag] ?? 0, color: critical.has(flag) ? "#dc2626" : chartColor(index) }))}
                    />
                </Section>
                <Section title="Próximas ações" description="Cada conversa aparece uma vez, pelo motivo mais urgente." className="lg:col-span-2">
                    {data.proximasAcoes.length === 0 ? (
                        <p className="py-4 text-center text-xs text-muted-foreground">Nenhuma conversa pendente. Bom trabalho!</p>
                    ) : (
                        <motion.ul variants={listContainer} initial="hidden" animate="visible" className="space-y-0.5">
                            {data.proximasAcoes.map((action) => (
                                <motion.li key={action.conversationId} variants={listItem}>
                                    <Link href={`/${slug}/atendimento?conversa=${action.conversationId}`} className={row}>
                                        <MessageSquare className="h-3.5 w-3.5 shrink-0 text-muted-foreground" aria-hidden />
                                        <span className="min-w-0 flex-1 truncate font-medium text-foreground">{action.nome}</span>
                                        <span className="shrink-0 rounded bg-muted px-1.5 py-0.5 text-[10px] font-semibold">{NEXT_ACTION_REASON[action.motivo]}</span>
                                        {action.ultimaMensagemEm && <span className="hidden shrink-0 text-[10px] text-muted-foreground sm:inline">{ago(action.ultimaMensagemEm)}</span>}
                                        <ChevronRight className="h-3.5 w-3.5 shrink-0 text-muted-foreground" aria-hidden />
                                    </Link>
                                </motion.li>
                            ))}
                        </motion.ul>
                    )}
                </Section>
            </div>
            <div className="grid gap-3 lg:grid-cols-2">
                <Section title="Leads quentes" description="Interesse 4 ou 5.">
                    {data.leadsQuentes.length === 0 ? (
                        <p className="py-4 text-center text-xs text-muted-foreground">Nenhum lead quente no momento.</p>
                    ) : (
                        <motion.ul variants={listContainer} initial="hidden" animate="visible" className="space-y-0.5">
                            {data.leadsQuentes.map((lead) => (
                                <motion.li key={lead.leadId} variants={listItem}>
                                    <Link href={lead.clientId ? `/${slug}/funil/${lead.clientId}` : `/${slug}/funil`} className={row}>
                                        <Flame className="h-3.5 w-3.5 shrink-0 fill-current text-orange-600" aria-hidden />
                                        <span className="min-w-0 flex-1 truncate font-medium text-foreground">{lead.razaoSocial}</span>
                                        <span className="shrink-0 text-[10px] text-muted-foreground">interesse {lead.interesse}</span>
                                    </Link>
                                </motion.li>
                            ))}
                        </motion.ul>
                    )}
                </Section>
                <Section title="Recém-atribuídos a você">
                    {data.recemAtribuidos.length === 0 ? (
                        <p className="py-4 text-center text-xs text-muted-foreground">Nenhum lead atribuído recentemente.</p>
                    ) : (
                        <motion.ul variants={listContainer} initial="hidden" animate="visible" className="space-y-0.5">
                            {data.recemAtribuidos.map((lead) => (
                                <motion.li key={lead.leadId} variants={listItem}>
                                    <Link href={lead.clientId ? `/${slug}/funil/${lead.clientId}` : `/${slug}/funil`} className={row}>
                                        <UserPlus className="h-3.5 w-3.5 shrink-0 text-muted-foreground" aria-hidden />
                                        <span className="min-w-0 flex-1 truncate font-medium text-foreground">{lead.razaoSocial}</span>
                                        <span className="shrink-0 text-[10px] text-muted-foreground">{ago(lead.em)}</span>
                                    </Link>
                                </motion.li>
                            ))}
                        </motion.ul>
                    )}
                </Section>
            </div>
        </div>
    )
}
