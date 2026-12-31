"use client"

import { useState } from "react"
import { format } from "date-fns"
import { ptBR } from "date-fns/locale"
import { AnimatePresence, motion } from "framer-motion"
import { Route } from "lucide-react"
import { listItem } from "@/components/motion/presets"
import { ErrorState } from "@/components/feedback/ErrorState"
import { ListPagination } from "@/components/ui/list-pagination"
import { Skeleton } from "@/components/zaturno/skeleton"
import { apiErrorMessage } from "@/lib/api"
import { guideTarget } from "@/features/guides/catalog/targets"
import { usePermissions } from "@/features/users/hooks/usePermissions"
import { INTERACTION_KIND_LABELS } from "../../constants"
import { useLeadJourney, useMarketingRealtime } from "../../hooks/useMarketing"
import type { MarketingInteractionDto } from "../../types"
import { ContactMarketingCard } from "../consent/ContactMarketingCard"
import { ConversionHistorySection } from "../conversions/ConversionHistorySection"
import { OriginBadge } from "./OriginBadge"

const when = (iso: string) => format(new Date(iso), "dd/MM/yyyy HH:mm", { locale: ptBR })

export interface JourneyContact {
    id: string
    nome: string
}

interface JourneySectionProps {
    leadId: string | null
    /** Contatos da ficha: a autorização é de cada um. */
    contacts: readonly JourneyContact[]
}

/**
 * Origem e jornada (ZC-93), na ficha do cliente e no lead sem cliente: aquisição, primeira e última origens, histórico
 * paginado, as conversões (ZC-95) e a autorização de cada contato. Sem nenhuma permissão de Marketing, a seção não aparece.
 */
export function JourneySection({ leadId, contacts }: JourneySectionProps) {
    const { can, canAny } = usePermissions()
    if (!canAny(["marketing.view", "marketing.consent", "marketing.privacy"])) return null
    const canView = can("marketing.view")
    if (!(canView && leadId) && contacts.length === 0) return null
    return <JourneyContent leadId={canView ? leadId : null} contacts={contacts} />
}

function JourneyContent({ leadId, contacts }: JourneySectionProps) {
    useMarketingRealtime()
    return (
        <section className="space-y-3 rounded-xl border p-4" aria-labelledby="origem-jornada-title" {...guideTarget("clientes.origem-jornada")}>
            <h2 id="origem-jornada-title" className="flex items-center gap-2 text-sm font-semibold">
                <Route className="h-4 w-4 text-primary" aria-hidden /> Origem e jornada
            </h2>
            {leadId && <Journey key={leadId} leadId={leadId} />}
            {leadId && <ConversionHistorySection key={`conversoes-${leadId}`} leadId={leadId} />}
            {contacts.length > 0 && (
                <ul className="space-y-2" aria-label="Autorização publicitária por contato">
                    {contacts.map((contact) => (
                        <li key={contact.id}>
                            <ContactMarketingCard contact={contact} />
                        </li>
                    ))}
                </ul>
            )}
        </section>
    )
}

function Journey({ leadId }: { leadId: string }) {
    const [page, setPage] = useState(1)
    const journey = useLeadJourney(leadId, page)
    if (journey.isLoading) return <Skeleton shape="rect" height="6rem" />
    if (journey.isError || !journey.data) return <ErrorState title="Não foi possível carregar a jornada" description={apiErrorMessage(journey.error, "Tente novamente.")} onRetry={() => void journey.refetch()} />
    const { aquisicao, primeira, ultima, vinculoSite, interacoes, total, limit } = journey.data
    return (
        <div className="space-y-3">
            <dl className="grid grid-cols-1 gap-3 rounded-lg border p-3 text-xs sm:grid-cols-3">
                <div className="space-y-1">
                    <dt className="text-muted-foreground">Aquisição</dt>
                    <dd className="space-y-1">
                        <OriginBadge origin={aquisicao} />
                        {aquisicao.em && <p className="text-muted-foreground">{when(aquisicao.em)}</p>}
                    </dd>
                </div>
                <Edge label="Primeira origem conhecida" interaction={primeira} />
                <Edge label="Última origem conhecida" interaction={ultima} />
            </dl>
            <p className="text-xs">
                <span className="text-muted-foreground">WhatsApp via site: </span>
                {vinculoSite ? `vínculo confirmado por referência${vinculoSite.site ? ` (${vinculoSite.site})` : ""} em ${when(vinculoSite.em)}` : "Sem evidência de vínculo com o site"}
            </p>
            {interacoes.length === 0 ? (
                <p className="text-xs text-muted-foreground">Nenhuma interação publicitária registrada. Elas aparecem quando o contato autorizado chega por um anúncio, uma publicação ou uma campanha do site.</p>
            ) : (
                <ol className="ml-1 space-y-3 border-l pl-4" aria-label="Interações publicitárias">
                    <AnimatePresence mode="popLayout" initial={false}>
                        {interacoes.map((item) => (
                            <motion.li key={item.id} variants={listItem} initial="hidden" animate="visible" exit="exit" className="relative space-y-0.5 text-xs">
                                <span className="absolute -left-[21px] top-1 h-2 w-2 rounded-full bg-primary" aria-hidden />
                                <p className="flex flex-wrap items-center gap-1.5 font-medium">
                                    <OriginBadge origin={item} />
                                    <span className="rounded-full border px-1.5 py-px text-[10px] font-normal text-muted-foreground">{INTERACTION_KIND_LABELS[item.natureza]}</span>
                                </p>
                                {item.titulo && <p className="wrap-anywhere">{item.titulo}</p>}
                                <References interaction={item} />
                                <p className="text-muted-foreground">
                                    {when(item.ocorridaEm)} · {item.canal} · {item.fonte}
                                </p>
                                {item.vinculoEm && <p className="text-muted-foreground">Conversa no WhatsApp confirmada por referência em {when(item.vinculoEm)}</p>}
                            </motion.li>
                        ))}
                    </AnimatePresence>
                </ol>
            )}
            {total > limit && <ListPagination page={page} pageSize={limit} total={total} onPageChange={setPage} />}
        </div>
    )
}

function Edge({ label, interaction }: { label: string; interaction: MarketingInteractionDto | null }) {
    return (
        <div className="space-y-1">
            <dt className="text-muted-foreground">{label}</dt>
            <dd className="space-y-1">
                {interaction ? (
                    <>
                        <OriginBadge origin={interaction} />
                        <p className="text-muted-foreground">{when(interaction.ocorridaEm)}</p>
                    </>
                ) : (
                    "—"
                )}
            </dd>
        </div>
    )
}

/** Formulário, página, plataforma, site, campanha, conjunto e anúncio, só quando a origem os informou. */
function References({ interaction }: { interaction: MarketingInteractionDto }) {
    const items = [
        ["Formulário", interaction.formulario],
        ["Página", interaction.pagina],
        ["Plataforma", interaction.plataforma],
        ["Campanha", interaction.campanha],
        ["Conjunto", interaction.conjunto],
        ["Anúncio", interaction.anuncio],
        ["Site", interaction.site],
        ["Meio", interaction.meio],
        ["Termo", interaction.termo],
        ["Conteúdo", interaction.conteudo],
    ].filter(([, value]) => value)
    if (items.length === 0) return null
    return <p className="wrap-anywhere text-muted-foreground">{items.map(([label, value]) => `${label}: ${value}`).join(" · ")}</p>
}
