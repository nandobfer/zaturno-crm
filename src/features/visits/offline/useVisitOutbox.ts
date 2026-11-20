"use client"

import { useCallback, useEffect, useMemo, useSyncExternalStore } from "react"
import axios from "axios"
import { toast } from "sonner"
import { api, apiErrorMessage } from "@/lib/api"
import type { ApiResponse } from "@/lib/types/api"
import { useCompanySlug } from "@/features/companies/hooks/useCompanySlug"
import { unwrapApi } from "@/features/clients/hooks/useClients"
import { useRefreshVisits } from "../hooks/useVisits"
import { emptyOutbox, flushOutbox, loadOutbox, outboxSnapshot, subscribeOutbox, type OutboxItem, type OutboxPhoto, type OutboxSender } from "./visit-outbox"

/** Envio da fila pela API do CRM: foto direto ao storage (URL assinada) e depois o check-in/check-out. */
export const apiOutboxSender: OutboxSender = {
    async uploadPhoto(slug: string, visitId: string, photo: OutboxPhoto) {
        const target = unwrapApi((await api.post<ApiResponse<{ uploadUrl: string; key: string }>>(`/${slug}/visits/upload-url`, { visitId, mimeType: photo.mimeType, size: photo.blob.size })).data)
        await axios.put(target.uploadUrl, photo.blob, { headers: { "Content-Type": photo.mimeType } })
        return target.key
    },
    async send(item: OutboxItem, body: Record<string, unknown>) {
        const path = item.kind === "checkin" ? `/${item.slug}/visits/checkin` : `/${item.slug}/visits/${item.visitId}/checkout`
        return unwrapApi((await api.post<ApiResponse<unknown>>(path, body)).data)
    },
}

const RETRY_MS = 30_000

/** Itens aguardando envio desta empresa (selo "Aguardando envio"). */
export function useVisitOutbox(): OutboxItem[] {
    const slug = useCompanySlug()
    useEffect(() => void loadOutbox(), [])
    const all = useSyncExternalStore(subscribeOutbox, outboxSnapshot, emptyOutbox)
    return useMemo(() => all.filter((item) => item.slug === slug), [all, slug])
}

export function rejectedMessage(item: OutboxItem, error: unknown): string {
    const action = item.kind === "checkin" ? "O check-in" : "O check-out"
    return `${action} em ${item.clientNome} não foi aceito: ${apiErrorMessage(error, "tente de novo.")}`
}

/** Envia a fila agora; avisa o que foi recusado e refaz as telas. */
export function useFlushVisitOutbox() {
    const refresh = useRefreshVisits()
    return useCallback(async () => {
        const outcomes = await flushOutbox(apiOutboxSender, (item, error) => toast.error(rejectedMessage(item, error)))
        if ([...outcomes.values()].some((outcome) => outcome.status !== "pending")) refresh()
        return outcomes
    }, [refresh])
}

/**
 * Reenvio automático (no `CompanyShell`): ao abrir, quando a conexão volta e a cada 30 s enquanto houver itens.
 */
export function useVisitOutboxSync() {
    const pending = useVisitOutbox()
    const flush = useFlushVisitOutbox()
    const hasPending = pending.length > 0
    useEffect(() => {
        const onOnline = () => void flush()
        window.addEventListener("online", onOnline)
        return () => window.removeEventListener("online", onOnline)
    }, [flush])
    useEffect(() => {
        if (!hasPending) return
        void flush()
        const timer = setInterval(() => void flush(), RETRY_MS)
        return () => clearInterval(timer)
    }, [hasPending, flush])
}
