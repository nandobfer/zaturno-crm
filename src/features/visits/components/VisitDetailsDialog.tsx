"use client"

import type { ReactNode } from "react"
import { AnimatePresence, motion } from "framer-motion"
import { ExternalLink, ImageOff } from "lucide-react"
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog"
import { Skeleton } from "@/components/ui/skeleton"
import { ErrorState } from "@/components/feedback/ErrorState"
import { mapsUrl } from "@/lib/geo/maps-link"
import { useVisit } from "../hooks/useVisits"
import type { VisitDto, VisitPhotoDto } from "../types"
import { answerText } from "../utils/visit-form"
import { durationLabel } from "../utils/visit-format"
import { timeOfIso, visitDistanceText, visitWhenText } from "../utils/visit-display"
import { VisitResultBadge, VisitStatusBadge } from "./VisitBadges"

const fade = { initial: { opacity: 0 }, animate: { opacity: 1 }, exit: { opacity: 0 }, transition: { duration: 0.18 } }

function Item({ label, children }: { label: string; children: ReactNode }) {
    return (
        <div className="grid grid-cols-[8rem_1fr] gap-2 text-sm">
            <dt className="text-muted-foreground">{label}</dt>
            <dd className="min-w-0 break-words">{children}</dd>
        </div>
    )
}

function Photos({ photos }: { photos: VisitPhotoDto[] }) {
    if (!photos.length) return <span className="text-muted-foreground">Nenhuma</span>
    return (
        <span className="flex flex-wrap gap-2">
            {photos.map((photo, index) =>
                photo.url ? (
                    <a key={photo.key} href={photo.url} target="_blank" rel="noreferrer" className="block h-20 w-20 overflow-hidden rounded-md border">
                        {/* eslint-disable-next-line @next/next/no-img-element -- URL assinada do storage, sem domínio fixo para o next/image */}
                        <img src={photo.url} alt={`Foto ${index + 1}`} className="h-full w-full object-cover" />
                    </a>
                ) : (
                    <span key={photo.key} className="flex h-20 w-20 items-center justify-center rounded-md border bg-muted text-muted-foreground" title="Foto indisponível">
                        <ImageOff className="h-5 w-5" aria-hidden />
                    </span>
                ),
            )}
        </span>
    )
}

function Content({ visit }: { visit: VisitDto }) {
    const { checkin, checkout } = visit
    return (
        <div className="space-y-5">
            <div className="flex flex-wrap items-center gap-2">
                <VisitStatusBadge status={visit.status} />
                {checkout && <VisitResultBadge resultado={checkout.resultado} />}
                {visit.vendedorNome && <span className="text-xs text-muted-foreground">por {visit.vendedorNome}</span>}
            </div>
            <section className="space-y-2" aria-label="Check-in">
                <h3 className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">Check-in</h3>
                {checkin ? (
                    <dl className="space-y-1.5">
                        <Item label="Horário">{timeOfIso(checkin.em)}{checkin.offline ? " · enviado depois (sem internet)" : ""}</Item>
                        <Item label="Localização">
                            {checkin.localizacao ? (
                                <a href={mapsUrl(checkin.localizacao.latitude, checkin.localizacao.longitude)} target="_blank" rel="noreferrer" className="inline-flex items-center gap-1 text-primary hover:underline">
                                    Abrir no mapa <ExternalLink className="h-3.5 w-3.5" aria-hidden />
                                </a>
                            ) : (
                                "Sem localização (foto do local)"
                            )}
                        </Item>
                        <Item label="Distância">{visitDistanceText(visit)}</Item>
                        {checkin.justificativa && <Item label="Justificativa">{checkin.justificativa}</Item>}
                        {checkin.justificativaPendente && <Item label="Justificativa">Não informada: fora do raio, registrado sem internet</Item>}
                        <Item label="Fotos"><Photos photos={checkin.fotos} /></Item>
                    </dl>
                ) : (
                    <p className="text-sm text-muted-foreground">{visit.planejadaInicio ? `Planejada para as ${visit.planejadaInicio}, sem check-in.` : "Sem check-in."}</p>
                )}
            </section>
            <section className="space-y-2" aria-label="Check-out">
                <h3 className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">Check-out</h3>
                {checkout ? (
                    <dl className="space-y-1.5">
                        <Item label="Horário">{timeOfIso(checkout.em)} · {durationLabel(checkout.duracaoMin)}{checkout.aposFechamento ? " · recebido depois do fechamento automático" : ""}</Item>
                        {checkout.motivo && <Item label="Motivo">{checkout.motivo.texto ? `${checkout.motivo.nome}: ${checkout.motivo.texto}` : checkout.motivo.nome}</Item>}
                        {checkout.proposal && <Item label="Proposta">{checkout.proposal.numero}</Item>}
                        {checkout.respostas.map((answer) => (
                            <Item key={answer.campoId} label={answer.nome}>
                                {answer.tipo === "fotos" && Array.isArray(answer.valor) ? <Photos photos={answer.valor as VisitPhotoDto[]} /> : answerText(answer.tipo, answer.valor)}
                            </Item>
                        ))}
                        <Item label="Fotos"><Photos photos={checkout.fotos} /></Item>
                    </dl>
                ) : (
                    <p className="text-sm text-muted-foreground">{visit.status === "sem_checkout" ? "Fechada automaticamente à meia-noite, sem check-out. Não conta na cobertura." : "Ainda sem check-out."}</p>
                )}
            </section>
        </div>
    )
}

/** Detalhe da visita (issue #51): check-in (localização, distância, justificativa, fotos) e check-out (resultado, formulário, fotos). */
export function VisitDetailsDialog({ visit, onOpenChange }: { visit: VisitDto | null; onOpenChange: (open: boolean) => void }) {
    const detail = useVisit(visit?.id ?? null)
    const state = detail.isLoading ? "loading" : detail.isError || !detail.data ? "error" : "ready"
    return (
        <Dialog open={visit !== null} onOpenChange={onOpenChange}>
            <DialogContent className="max-h-[90vh] max-w-xl overflow-y-auto">
                <DialogHeader>
                    <DialogTitle>Visita em {visit?.clientNome}</DialogTitle>
                    <DialogDescription>{visit ? visitWhenText(visit) : ""}</DialogDescription>
                </DialogHeader>
                <AnimatePresence mode="wait" initial={false}>
                    <motion.div key={state} {...fade}>
                        {state === "loading" && <Skeleton className="h-48 w-full" aria-label="Carregando a visita" />}
                        {state === "error" && <ErrorState title="Não foi possível carregar a visita" onRetry={() => void detail.refetch()} />}
                        {state === "ready" && <Content visit={detail.data!} />}
                    </motion.div>
                </AnimatePresence>
            </DialogContent>
        </Dialog>
    )
}
