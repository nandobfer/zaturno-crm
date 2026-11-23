"use client"

import { AnimatePresence, motion } from "framer-motion"
import { ErrorState } from "@/components/feedback/ErrorState"
import { fadeUp, tabSwap } from "@/components/motion/presets"
import { Tabs } from "@/components/zaturno/tabs"
import { useCompanySlug } from "@/features/companies/hooks/useCompanySlug"
import { usePermissions } from "@/features/users/hooks/usePermissions"
import { ClientProposalsTab } from "@/features/proposals/components/client-history/ClientProposalsTab"
import { ShowCancelledToggle } from "@/features/proposals/components/client-history/ShowCancelledToggle"
import { useClientProposals, useClientProposalsRealtime } from "@/features/proposals/hooks/useClientProposals"
import { historyCount } from "@/features/proposals/utils/client-history"
import { useClient } from "../../hooks/useClients"
import { useClientPageFilters, useClientPageTab, type ClientPageTab } from "../../hooks/useClientPageFilters"
import { ClientPageHeader } from "./ClientPageHeader"
import { ClientKeyFacts } from "./ClientKeyFacts"
import { ClientNotFound } from "./ClientNotFound"
import { ClientOverviewTab } from "./ClientOverviewTab"
import { ClientPageSkeleton } from "./ClientPageSkeleton"
import { useDocumentTitle } from "@/features/layout/hooks/useDocumentTitle"

const isNotFound = (error: unknown) => (error as { response?: { status?: number } } | null)?.response?.status === 404

/**
 * Página do cliente (`/[slug]/clientes/[clienteId]`): caminho com volta à lista filtrada,
 * cabeçalho, dados principais e as abas "Visão geral" e "Cotações e propostas" (esta com
 * `proposals.view` ou `quotes.view`; o contador soma só as vigentes). Cada aba no caminho
 * (`/{empresa}/clientes/{id}/visao-geral|historico`, ZC-27); filtros do histórico na URL; fora do escopo = "não encontrado".
 */
export function ClientPage({ clientId }: { clientId: string }) {
    const slug = useCompanySlug()
    const { can } = usePermissions()
    const canHistory = can("proposals.view") || can("quotes.view")
    const { filters, setFilters } = useClientPageFilters()
    const { active: aba, go } = useClientPageTab(slug, clientId)
    const clientQuery = useClient(clientId)
    const client = clientQuery.data
    const history = useClientProposals(clientId, canHistory && Boolean(client))
    useClientProposalsRealtime(clientId, canHistory)
    useDocumentTitle(client?.razaoSocial)

    if (clientQuery.isLoading || (client && !aba)) return <ClientPageSkeleton />
    if (!client) {
        return (
            <div className="space-y-4">
                {clientQuery.isError && !isNotFound(clientQuery.error) ? <ErrorState onRetry={() => void clientQuery.refetch()} /> : <ClientNotFound slug={slug} />}
            </div>
        )
    }

    const funnelHref = client.lead && can("funnel.view") ? `/${slug}/funil/${client.id}` : null
    const count = history.data ? historyCount(history.data) : null
    const setTab = (tab: string) => go(tab as ClientPageTab)
    const historyFilters = { categoria: filters.categoria, status: filters.status, envioDe: filters.envioDe, envioAte: filters.envioAte, vencDe: filters.vencDe, vencAte: filters.vencAte }

    return (
        <motion.div variants={fadeUp} initial="hidden" animate="visible" className="space-y-4">
            <ClientPageHeader client={client} slug={slug} />
            <ClientKeyFacts client={client} />
            <div className="flex flex-wrap items-center justify-between gap-2">
                <Tabs
                    label="Seções do cliente"
                    items={[
                        { value: "visao-geral", label: "Visão geral" },
                        ...(canHistory ? [{ value: "historico", label: "Cotações e propostas", ...(count !== null ? { count } : {}) }] : []),
                    ]}
                    value={aba ?? "visao-geral"}
                    onValueChange={setTab}
                    className="min-w-0"
                />
            <AnimatePresence initial={false}>
                {aba === "historico" && (
                    <motion.div key="show-cancelled" variants={fadeUp} initial="hidden" animate="visible" exit="exit" className="ml-auto">
                        <ShowCancelledToggle />
                    </motion.div>
                )}
            </AnimatePresence>
            </div>
            <AnimatePresence mode="wait" initial={false}>
                <motion.div key={aba} role="tabpanel" variants={tabSwap} initial="hidden" animate="visible" exit="exit">
                    {aba === "historico" ? (
                        <ClientProposalsTab
                            query={history}
                            filters={historyFilters}
                            page={Math.max(1, Number(filters.pagina) || 1)}
                            onFiltersChange={(patch) => setFilters((current) => ({ ...current, pagina: "", ...patch }))}
                            funnelHref={funnelHref}
                            can={{ cotacoes: can("quotes.view"), propostas: can("proposals.view"), baixarCotacao: can("quotes.send") }}
                        />
                    ) : (
                        <ClientOverviewTab client={client} slug={slug} />
                    )}
                </motion.div>
            </AnimatePresence>
        </motion.div>
    )
}
