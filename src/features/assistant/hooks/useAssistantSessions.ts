"use client"

import { useMemo } from "react"
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query"
import { toast } from "sonner"
import { api } from "@/lib/api"
import { userChannel } from "@/lib/pusher/channel-names"
import { useCompanyRealtime } from "@/lib/pusher/useCompanyRealtime"
import { useCurrentUser } from "@/features/users/hooks/useCurrentUser"
import { ASSISTANT_SESSION_DELETED_EVENT, ASSISTANT_SESSION_UPDATED_EVENT } from "../constants"
import { friendlyError } from "../friendly"
import { apiErrorCode } from "@/lib/api"
import type { AssistantSessionDetailDto, AssistantSessionDto, AssistantStatusDto } from "../types"

/** Conversas do assistente (cópia de `useOpexSessions` do Agente Opex): lista, detalhe, nova, renomear, arquivar e excluir. */

export const assistantKeys = {
    all: ["assistant"] as const,
    status: () => [...assistantKeys.all, "status"] as const,
    sessions: () => [...assistantKeys.all, "sessions"] as const,
    session: (id: string) => [...assistantKeys.all, "session", id] as const,
}

export function useAssistantStatus(enabled = true) {
    return useQuery({ queryKey: assistantKeys.status(), queryFn: async () => (await api.get<{ data: AssistantStatusDto }>("/assistant/status")).data.data, staleTime: 60_000, enabled })
}

/** Busca da lista no servidor (usada pela query e pela verificação das abas, que não pode ser cancelada pelo cache). */
export async function fetchAssistantSessions(): Promise<AssistantSessionDto[]> {
    return (await api.get<{ data: AssistantSessionDto[] }>("/assistant/sessions")).data.data
}

export function useAssistantSessions(enabled = true) {
    return useQuery({ queryKey: assistantKeys.sessions(), queryFn: fetchAssistantSessions, staleTime: 30_000, enabled })
}

export function useAssistantSession(id: string | null) {
    return useQuery({
        queryKey: assistantKeys.session(id ?? "none"),
        queryFn: async () => (await api.get<{ data: AssistantSessionDetailDto }>(`/assistant/sessions/${id}`)).data.data,
        enabled: Boolean(id),
        staleTime: 30_000,
    })
}

export function useCreateAssistantSession() {
    const queryClient = useQueryClient()
    return useMutation({
        mutationFn: async (slug: string | null) => (await api.post<{ data: AssistantSessionDto }>("/assistant/sessions", { slug })).data.data,
        onSuccess: (session) => {
            queryClient.setQueryData<AssistantSessionDto[]>(assistantKeys.sessions(), (list) => [session, ...(list ?? []).filter((item) => item.id !== session.id)])
            queryClient.setQueryData<AssistantSessionDetailDto>(assistantKeys.session(session.id), { session, messages: [] })
        },
        onError: (error) => toast.error(friendlyError(apiErrorCode(error))),
    })
}

/** Renomear/arquivar com resposta otimista e reversão. */
export function useUpdateAssistantSession() {
    const queryClient = useQueryClient()
    return useMutation({
        mutationFn: async (input: { id: string; title?: string; archived?: boolean }) => (await api.patch<{ data: AssistantSessionDto }>(`/assistant/sessions/${input.id}`, { title: input.title, archived: input.archived })).data.data,
        onMutate: async (input) => {
            await queryClient.cancelQueries({ queryKey: assistantKeys.sessions() })
            const previous = queryClient.getQueryData<AssistantSessionDto[]>(assistantKeys.sessions())
            queryClient.setQueryData<AssistantSessionDto[]>(assistantKeys.sessions(), (list) =>
                (list ?? []).map((item) => (item.id === input.id ? { ...item, ...(input.title !== undefined ? { title: input.title, titleSource: "manual" as const } : {}), ...(input.archived !== undefined ? { archived: input.archived } : {}) } : item)),
            )
            return { previous }
        },
        onError: (error, _input, context) => {
            if (context?.previous) queryClient.setQueryData(assistantKeys.sessions(), context.previous)
            toast.error(friendlyError(apiErrorCode(error)))
        },
        onSettled: () => void queryClient.invalidateQueries({ queryKey: assistantKeys.sessions() }),
    })
}

export function useDeleteAssistantSession() {
    const queryClient = useQueryClient()
    return useMutation({
        mutationFn: async (id: string) => api.delete(`/assistant/sessions/${id}`),
        onMutate: async (id) => {
            await queryClient.cancelQueries({ queryKey: assistantKeys.sessions() })
            const previous = queryClient.getQueryData<AssistantSessionDto[]>(assistantKeys.sessions())
            queryClient.setQueryData<AssistantSessionDto[]>(assistantKeys.sessions(), (list) => (list ?? []).filter((item) => item.id !== id))
            return { previous }
        },
        onError: (error, _id, context) => {
            if (context?.previous) queryClient.setQueryData(assistantKeys.sessions(), context.previous)
            toast.error(friendlyError(apiErrorCode(error)))
        },
        onSuccess: () => toast.success("Conversa excluída"),
        // Uma busca da lista que correu junto com o DELETE pode ter reposto a conversa: o estado final vem do servidor.
        onSettled: () => void queryClient.invalidateQueries({ queryKey: assistantKeys.sessions() }),
    })
}

/** Tempo real no canal da própria pessoa: outra aba atualizou ou excluiu uma conversa. */
export function useAssistantRealtime() {
    const queryClient = useQueryClient()
    const { data: me } = useCurrentUser()
    const myId = me?._id ?? null
    const channels = useMemo(() => (myId ? [userChannel(myId)] : []), [myId])
    useCompanyRealtime(
        {
            [ASSISTANT_SESSION_UPDATED_EVENT]: (payload) => {
                void queryClient.invalidateQueries({ queryKey: assistantKeys.sessions() })
                if (typeof payload.id === "string") void queryClient.invalidateQueries({ queryKey: assistantKeys.session(payload.id) })
            },
            [ASSISTANT_SESSION_DELETED_EVENT]: (payload) => {
                if (typeof payload.id !== "string") return
                queryClient.setQueryData<AssistantSessionDto[]>(assistantKeys.sessions(), (list) => (list ?? []).filter((item) => item.id !== payload.id))
                queryClient.removeQueries({ queryKey: assistantKeys.session(payload.id) })
            },
        },
        channels,
    )
}
