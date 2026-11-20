"use client"

import { useMemo } from "react"
import { useMutation } from "@tanstack/react-query"
import { toast } from "sonner"
import { useCompanySlug } from "@/features/companies/hooks/useCompanySlug"
import { brasiliaDay } from "@/features/offers/constants"
import type { CoordinatesData } from "../schemas"
import type { CheckoutResponse, VisitDto } from "../types"
import { suggestNextStep, type NextStepSuggestion } from "../utils/next-step"
import { newObjectId } from "../utils/visit-format"
import { cycleLevel } from "../utils/visit-cycle"
import { apiOutboxSender, rejectedMessage, useVisitOutbox } from "../offline/useVisitOutbox"
import { enqueue, flushOutbox, markOffline, type OutboxItem, type OutboxPhoto } from "../offline/visit-outbox"
import type { VisitResult } from "../constants"
import { useCurrentVisit, useRefreshVisits, useVisitConfig } from "./useVisits"

/**
 * Check-in e check-out pelo aparelho (issue #51): tudo passa pela fila local. Com internet, sai na hora e devolve
 * a resposta do servidor (erro de regra volta para o formulário, no campo). Sem internet, fica "Aguardando envio"
 * com o horário real e sai quando a conexão volta.
 */

export type PendingResult = { pending: true; visitId: string }

const isOffline = () => typeof navigator !== "undefined" && navigator.onLine === false

async function submit(item: OutboxItem, refresh: () => void): Promise<{ result: unknown } | PendingResult> {
    const outcomes = await flushOutbox(apiOutboxSender, (other, error) => {
        if (other.key !== item.key) toast.error(rejectedMessage(other, error))
    })
    const outcome = outcomes.get(item.key)
    if ([...outcomes.values()].some((value) => value.status !== "pending")) refresh()
    if (outcome?.status === "sent") return { result: outcome.result }
    if (outcome?.status === "rejected") throw outcome.error
    await markOffline(item.key)
    return { pending: true, visitId: item.visitId }
}

export interface CheckInInput {
    client: { id: string; nome: string }
    appointmentId?: string | null
    localizacao: CoordinatesData | null
    justificativa?: string
    photos: Blob[]
}

export function useCheckIn() {
    const slug = useCompanySlug()
    const refresh = useRefreshVisits()
    return useMutation({
        mutationFn: async (input: CheckInInput): Promise<VisitDto | PendingResult> => {
            const id = newObjectId()
            const photos: OutboxPhoto[] = input.photos.map((blob) => ({ field: "fotos", blob, mimeType: blob.type || "image/jpeg" }))
            const item = await enqueue({
                slug,
                kind: "checkin",
                visitId: id,
                clientId: input.client.id,
                clientNome: input.client.nome,
                body: { id, clientId: input.client.id, appointmentId: input.appointmentId ?? null, em: new Date().toISOString(), localizacao: input.localizacao, fotos: [], justificativa: input.justificativa?.trim() || undefined, offline: isOffline() },
                photos,
            })
            const sent = await submit(item, refresh)
            return "pending" in sent ? sent : (sent.result as VisitDto)
        },
        onSuccess: (result, input) => {
            if ("pending" in result) toast.info(`Check-in em ${input.client.nome} guardado no aparelho. Ele será enviado quando a conexão voltar.`)
            else toast.success(`Check-in em ${input.client.nome} registrado.`)
        },
    })
}

export interface CheckOutInput {
    visit: { id: string; clientId: string; clientNome: string }
    resultado: VisitResult
    motivo: { id: string; texto?: string } | null
    proposalId: string | null
    respostas: Record<string, unknown>
    /** Fotos da visita (`fotos`) e dos campos "Fotos" do formulário (`respostas.{id}`). */
    photos: Array<{ field: string; blob: Blob }>
    /** Importância do cliente, para o próximo passo sugerido sem internet. */
    nivel?: string | null
}

export type CheckOutResult = CheckoutResponse | (PendingResult & { proximoPasso: NextStepSuggestion | null })

export function useCheckOut() {
    const slug = useCompanySlug()
    const refresh = useRefreshVisits()
    const config = useVisitConfig()
    return useMutation({
        mutationFn: async (input: CheckOutInput): Promise<CheckOutResult> => {
            const item = await enqueue({
                slug,
                kind: "checkout",
                visitId: input.visit.id,
                clientId: input.visit.clientId,
                clientNome: input.visit.clientNome,
                body: {
                    em: new Date().toISOString(),
                    resultado: input.resultado,
                    motivo: input.resultado === "sem_venda" ? input.motivo : null,
                    proposalId: input.resultado === "proposta" ? input.proposalId : null,
                    respostas: input.respostas,
                    fotos: [],
                    offline: isOffline(),
                },
                photos: input.photos.map((photo) => ({ field: photo.field, blob: photo.blob, mimeType: photo.blob.type || "image/jpeg" })),
            })
            const sent = await submit(item, refresh)
            if (!("pending" in sent)) return sent.result as CheckoutResponse
            // Sem internet: a sugestão sai do aparelho, pelo ciclo do cliente.
            const ciclo = config.data?.ciclo
            const proximoPasso = ciclo ? suggestNextStep({ resultado: input.resultado, hoje: brasiliaDay(new Date()), prazoCicloDias: ciclo[cycleLevel(input.nivel ?? "media")] }) : null
            return { ...sent, proximoPasso }
        },
        onSuccess: (result, input) => {
            if ("pending" in result) toast.info(`Check-out em ${input.visit.clientNome} guardado no aparelho. Ele será enviado quando a conexão voltar.`)
            else toast.success(`Visita em ${input.visit.clientNome} finalizada.`)
        },
    })
}

export interface ActiveVisit {
    id: string
    clientId: string
    clientNome: string
    checkinEm: string
    /** Check-in ainda no aparelho ("Aguardando envio"). */
    pendente: boolean
}

/**
 * Visita em andamento de quem está logado, com a fila do aparelho: check-in guardado conta como em andamento;
 * check-out guardado tira a visita do destaque (fica "Aguardando envio" na lista).
 */
export function useActiveVisit(): { visit: ActiveVisit | null; isLoading: boolean; pendingCheckouts: OutboxItem[] } {
    const current = useCurrentVisit()
    const outbox = useVisitOutbox()
    return useMemo(() => {
        const pendingCheckouts = outbox.filter((item) => item.kind === "checkout")
        const closing = new Set(pendingCheckouts.map((item) => item.visitId))
        const pendingCheckin = [...outbox].reverse().find((item) => item.kind === "checkin" && !closing.has(item.visitId))
        const server = current.data?.visit
        let visit: ActiveVisit | null = null
        if (server && !closing.has(server.id) && server.checkin) visit = { id: server.id, clientId: server.clientId, clientNome: server.clientNome, checkinEm: server.checkin.em, pendente: false }
        else if (pendingCheckin) visit = { id: pendingCheckin.visitId, clientId: pendingCheckin.clientId, clientNome: pendingCheckin.clientNome, checkinEm: String(pendingCheckin.body.em), pendente: true }
        return { visit, isLoading: current.isLoading, pendingCheckouts }
    }, [current.data, current.isLoading, outbox])
}
