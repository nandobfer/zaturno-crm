"use client"

import { useMemo, useState } from "react"
import { AnimatePresence, motion } from "framer-motion"
import { ExternalLink, MapPin, MapPinned, Pencil } from "lucide-react"
import { Button } from "@/components/ui/button"
import { Skeleton } from "@/components/ui/skeleton"
import { ErrorState } from "@/components/feedback/ErrorState"
import { listItem } from "@/components/motion/presets"
import { mapsUrl } from "@/lib/geo/maps-link"
import { usePermissions } from "@/features/users/hooks/usePermissions"
import { useClientVisitSummary, useVisits } from "../../hooks/useVisits"
import { useVisitOutbox } from "../../offline/useVisitOutbox"
import type { VisitDto } from "../../types"
import { durationLabel } from "../../utils/visit-format"
import { visitWhenText } from "../../utils/visit-display"
import { PendingSyncBadge, VisitCycleBadge, VisitResultBadge, VisitStatusBadge } from "../VisitBadges"
import { VisitDetailsDialog } from "../VisitDetailsDialog"
import { ClientLocationDialog } from "./ClientLocationDialog"

const fade = { initial: { opacity: 0 }, animate: { opacity: 1 }, exit: { opacity: 0 }, transition: { duration: 0.15 } }

/**
 * Histórico de visitas na ficha (issue #51): localização do cliente (com "Corrigir" para quem edita clientes),
 * ciclo de visita e as visitas que a pessoa vê, com o detalhe de cada uma. Visitas desligado não esconde o
 * histórico.
 */
export function ClientVisitsSection({ client }: { client: { id: string; nome: string } }) {
    const { can } = usePermissions()
    const summary = useClientVisitSummary(client.id)
    const query = useVisits({ visao: "minha", vendedor: [], resultado: [], status: [], clientId: client.id })
    const outbox = useVisitOutbox()
    const [open, setOpen] = useState<VisitDto | null>(null)
    const [editing, setEditing] = useState(false)
    const items = useMemo(() => query.data?.pages.flatMap((page) => page.items) ?? [], [query.data])
    const pending = useMemo(() => new Set(outbox.map((item) => item.visitId)), [outbox])
    const loc = summary.data?.localizacao ?? null
    const state = query.isLoading ? "loading" : query.isError ? "error" : items.length === 0 ? "empty" : "list"
    if (!summary.data?.visitasAtivo && state === "empty") return null

    return (
        <section className="space-y-3" aria-labelledby="historico-visitas-title">
            <div className="flex flex-wrap items-center justify-between gap-2">
                <h2 id="historico-visitas-title" className="flex items-center gap-2 text-sm font-semibold">
                    <MapPinned className="h-4 w-4 text-primary" aria-hidden /> Histórico de visitas
                </h2>
                <VisitCycleBadge ciclo={summary.data?.ciclo} />
            </div>
            <div className="flex flex-wrap items-center gap-2 text-xs text-muted-foreground">
                <MapPin className="h-3.5 w-3.5" aria-hidden />
                {loc ? (
                    <a href={mapsUrl(loc.latitude, loc.longitude)} target="_blank" rel="noreferrer" className="inline-flex items-center gap-1 text-primary hover:underline">
                        Localização {loc.origem === "checkin" ? "do primeiro check-in" : "corrigida"} <ExternalLink className="h-3 w-3" aria-hidden />
                    </a>
                ) : (
                    <span>Sem localização: o primeiro check-in com localização define o ponto do cliente.</span>
                )}
                {can("clients.edit") && (
                    <Button type="button" size="sm" variant="ghost" className="h-7" onClick={() => setEditing(true)}>
                        <Pencil className="mr-1 h-3.5 w-3.5" aria-hidden /> {loc ? "Corrigir" : "Informar"}
                    </Button>
                )}
            </div>
            <AnimatePresence mode="wait" initial={false}>
                <motion.div key={state} {...fade}>
                    {state === "loading" && <Skeleton className="h-16 w-full" aria-label="Carregando as visitas" />}
                    {state === "error" && <ErrorState title="Não foi possível carregar as visitas" onRetry={() => void query.refetch()} />}
                    {state === "empty" && <p className="text-sm text-muted-foreground">Nenhuma visita registrada.</p>}
                    {state === "list" && (
                        <ul className="divide-y rounded-md border" aria-label="Visitas do cliente">
                            <AnimatePresence initial={false}>
                                {items.map((item) => (
                                    <motion.li key={item.id} layout="position" variants={listItem} initial="hidden" animate="visible" exit="exit">
                                        <button type="button" onClick={() => setOpen(item)} className="flex w-full flex-wrap items-center gap-2 px-3 py-2 text-left text-sm transition-colors hover:bg-muted/50" data-testid="client-visit-row">
                                            <span className="min-w-0 flex-1">
                                                <span className="block truncate font-medium">{visitWhenText(item)}</span>
                                                <span className="block truncate text-xs text-muted-foreground">
                                                    {item.vendedorNome ?? "Vendedor sem acesso"} · {durationLabel(item.checkout?.duracaoMin)}
                                                </span>
                                            </span>
                                            {item.checkout && <VisitResultBadge resultado={item.checkout.resultado} />}
                                            <VisitStatusBadge status={item.status} />
                                            <PendingSyncBadge show={pending.has(item.id)} />
                                        </button>
                                    </motion.li>
                                ))}
                            </AnimatePresence>
                        </ul>
                    )}
                </motion.div>
            </AnimatePresence>
            {query.hasNextPage && (
                <Button type="button" variant="ghost" size="sm" onClick={() => void query.fetchNextPage()} disabled={query.isFetchingNextPage}>
                    Ver mais visitas
                </Button>
            )}
            <VisitDetailsDialog visit={open} onOpenChange={(next) => !next && setOpen(null)} />
            {can("clients.edit") && <ClientLocationDialog open={editing} onOpenChange={setEditing} client={client} current={loc ? { latitude: loc.latitude, longitude: loc.longitude } : null} />}
        </section>
    )
}
