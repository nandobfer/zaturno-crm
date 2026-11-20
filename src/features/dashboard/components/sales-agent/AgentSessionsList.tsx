"use client"

import { useState } from "react"
import Link from "next/link"
import { AnimatePresence, motion } from "framer-motion"
import { format } from "date-fns"
import { ptBR } from "date-fns/locale"
import { FileText } from "lucide-react"
import { Button } from "@/components/ui/button"
import { Skeleton } from "@/components/ui/skeleton"
import { ErrorState } from "@/components/feedback/ErrorState"
import { listItem } from "@/components/motion/presets"
import { useCompanySlug } from "@/features/companies/hooks/useCompanySlug"
import { SEGMENT_LABELS } from "@/features/sales-agent/constants"
import type { DashboardFilters } from "../../hooks/useDashboardFilters"
import { SESSIONS_PAGE_SIZE, useSalesAgentSessions, type AgentFilters } from "../../hooks/useSalesAgentDashboard"
import { Section, SectionEmpty } from "../TabContent"

/** Lista de atendimentos (fim da aba): mesmos filtros; cada linha abre a conversa no Atendimento. */
export function AgentSessionsList({ dashboard, agent }: { dashboard: DashboardFilters; agent: AgentFilters }) {
    const slug = useCompanySlug()
    const filtersKey = JSON.stringify([dashboard, agent])
    const [paging, setPaging] = useState({ key: filtersKey, page: 1 })
    // Filtro novo volta para a primeira página.
    const page = paging.key === filtersKey ? paging.page : 1
    const setPage = (next: number) => setPaging({ key: filtersKey, page: next })
    const sessions = useSalesAgentSessions(dashboard, agent, page)
    const items = sessions.data?.data ?? []
    const total = sessions.data?.pagination?.total ?? 0

    return (
        <Section title="Atendimentos" description={`${total.toLocaleString("pt-BR")} no período · clique para abrir a conversa`}>
            {sessions.isLoading ? (
                <Skeleton className="h-64 w-full" />
            ) : sessions.isError ? (
                <ErrorState title="Não foi possível carregar os atendimentos" onRetry={() => void sessions.refetch()} />
            ) : items.length === 0 ? (
                <SectionEmpty>Sem dados no período</SectionEmpty>
            ) : (
                <div className="-mx-4 -mb-4 border-t">
                    <ul className="divide-y" aria-label="Atendimentos do agente">
                        <AnimatePresence initial={false}>
                            {items.map((session) => (
                                <motion.li key={session.id} variants={listItem} initial="hidden" animate="visible" exit="exit">
                                    <Link href={`/${slug}/atendimento?conversa=${session.conversationId}`} className="flex flex-wrap items-center gap-x-4 gap-y-1 px-4 py-2.5 text-sm hover:bg-muted/50">
                                        <span className="min-w-0 flex-1 truncate font-medium">{session.contato}</span>
                                        <span className="text-xs text-muted-foreground">{format(new Date(session.iniciadoEm), "dd/MM HH:mm", { locale: ptBR })}</span>
                                        <span className="text-xs">
                                            {SEGMENT_LABELS[session.segmento]}
                                            {session.grupo === "controle" ? " · controle" : ""}
                                        </span>
                                        <span className="text-xs">{session.motivoTexto ?? (session.status === "ativo" ? "Em atendimento" : (session.encerramento ?? "—"))}</span>
                                        <span className="text-xs text-muted-foreground">{session.destino ? (session.destino.tipo === "vendedor" ? (session.destino.nome ?? "Vendedor") : "Bolsão") : "—"}</span>
                                        {session.cotacao && (
                                            <span className="inline-flex items-center gap-1 rounded-full bg-primary/10 px-2 py-0.5 text-[11px] font-medium text-primary">
                                                <FileText className="h-3 w-3" aria-hidden /> {session.cotacao.codigo ?? "Cotação"}
                                            </span>
                                        )}
                                    </Link>
                                </motion.li>
                            ))}
                        </AnimatePresence>
                    </ul>
                    {total > SESSIONS_PAGE_SIZE && (
                        <div className="flex items-center justify-between border-t px-4 py-2 text-xs text-muted-foreground">
                            <span>
                                {(page - 1) * SESSIONS_PAGE_SIZE + 1}–{Math.min(page * SESSIONS_PAGE_SIZE, total)} de {total}
                            </span>
                            <div className="flex gap-2">
                                <Button size="sm" variant="outline" disabled={page === 1} onClick={() => setPage(page - 1)}>
                                    Anterior
                                </Button>
                                <Button size="sm" variant="outline" disabled={page * SESSIONS_PAGE_SIZE >= total} onClick={() => setPage(page + 1)}>
                                    Próxima
                                </Button>
                            </div>
                        </div>
                    )}
                </div>
            )}
        </Section>
    )
}
