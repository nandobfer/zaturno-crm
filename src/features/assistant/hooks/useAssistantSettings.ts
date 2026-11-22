"use client"

import { useEffect } from "react"
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query"
import { toast } from "sonner"
import { api, apiErrorMessage } from "@/lib/api"
import { acquireChannel, isPusherClientAvailable, releaseChannel } from "@/lib/pusher/client"
import { integrationChannel } from "@/lib/pusher/channel-names"
import { ASSISTANT_CATALOG_UPDATED_EVENT } from "../constants"
import type { AssistantMcpServerDto, AssistantMcpServerInput } from "../mcp"
import type { AssistantSkillDto, AssistantSkillInput } from "../skills"
import type { AssistantToolMetaDto } from "../tool-tree"

/** Dados da aba do assistente em Integrações › Inteligência artificial: ferramentas, MCPs externos e skills. */

export const assistantSettingsKeys = {
    tools: ["assistant-settings", "tools"] as const,
    mcp: ["assistant-settings", "mcp"] as const,
    skills: ["assistant-settings", "skills"] as const,
}

const data = <T,>(response: { data: { data: T } }) => response.data.data

export function useAssistantToolCatalog() {
    return useQuery({ queryKey: assistantSettingsKeys.tools, queryFn: async () => data(await api.get<{ data: AssistantToolMetaDto[] }>("/ai/assistant/tools")), staleTime: 5 * 60_000 })
}

export function useAssistantMcpServers() {
    return useQuery({ queryKey: assistantSettingsKeys.mcp, queryFn: async () => data(await api.get<{ data: AssistantMcpServerDto[] }>("/ai/assistant/mcp-servers")) })
}

export function useSaveAssistantMcpServer() {
    const queryClient = useQueryClient()
    return useMutation({
        mutationFn: async ({ id, input }: { id: string | null; input: AssistantMcpServerInput }) =>
            data(id ? await api.put<{ data: AssistantMcpServerDto }>(`/ai/assistant/mcp-servers/${id}`, input) : await api.post<{ data: AssistantMcpServerDto }>("/ai/assistant/mcp-servers", input)),
        onSuccess: () => {
            toast.success("Servidor MCP salvo")
            void queryClient.invalidateQueries({ queryKey: assistantSettingsKeys.mcp })
        },
        onError: (error) => toast.error(apiErrorMessage(error, "Não foi possível salvar o servidor MCP.")),
    })
}

export function useDeleteAssistantMcpServer() {
    const queryClient = useQueryClient()
    return useMutation({
        mutationFn: async (id: string) => api.delete(`/ai/assistant/mcp-servers/${id}`),
        onMutate: async (id) => {
            await queryClient.cancelQueries({ queryKey: assistantSettingsKeys.mcp })
            const previous = queryClient.getQueryData<AssistantMcpServerDto[]>(assistantSettingsKeys.mcp)
            queryClient.setQueryData<AssistantMcpServerDto[]>(assistantSettingsKeys.mcp, (list) => (list ?? []).filter((item) => item.id !== id))
            return { previous }
        },
        onError: (error, _id, context) => {
            if (context?.previous) queryClient.setQueryData(assistantSettingsKeys.mcp, context.previous)
            toast.error(apiErrorMessage(error, "Não foi possível excluir o servidor MCP."))
        },
        onSuccess: () => toast.success("Servidor MCP excluído"),
    })
}

export function useRefreshAssistantMcpServer() {
    const queryClient = useQueryClient()
    return useMutation({
        mutationFn: async (id: string) => data(await api.post<{ data: AssistantMcpServerDto }>(`/ai/assistant/mcp-servers/${id}/refresh`)),
        onSuccess: (server) => {
            queryClient.setQueryData<AssistantMcpServerDto[]>(assistantSettingsKeys.mcp, (list) => (list ?? []).map((item) => (item.id === server.id ? server : item)))
            if (server.lastError) toast.error(`Não foi possível conectar: ${server.lastError}`)
            else toast.success(`${server.tools.length} ferramentas encontradas`)
        },
        onError: (error) => toast.error(apiErrorMessage(error, "Não foi possível testar o servidor MCP.")),
    })
}

export function useAssistantSkills() {
    return useQuery({ queryKey: assistantSettingsKeys.skills, queryFn: async () => data(await api.get<{ data: AssistantSkillDto[] }>("/ai/assistant/skills")) })
}

export function useSaveAssistantSkill() {
    const queryClient = useQueryClient()
    return useMutation({
        mutationFn: async ({ id, input }: { id: string | null; input: AssistantSkillInput }) =>
            data(id ? await api.put<{ data: AssistantSkillDto }>(`/ai/assistant/skills/${id}`, input) : await api.post<{ data: AssistantSkillDto }>("/ai/assistant/skills", input)),
        onSuccess: () => {
            toast.success("Skill salva")
            void queryClient.invalidateQueries({ queryKey: assistantSettingsKeys.skills })
        },
        onError: (error) => toast.error(apiErrorMessage(error, "Não foi possível salvar a skill.")),
    })
}

export function useInstallAssistantSkill() {
    const queryClient = useQueryClient()
    return useMutation({
        mutationFn: async (input: { source: string; ref?: string; enabled: boolean }) => data(await api.post<{ data: AssistantSkillDto }>("/ai/assistant/skills/install", input)),
        onSuccess: (skill) => {
            toast.success(`Skill ${skill.name} instalada`)
            void queryClient.invalidateQueries({ queryKey: assistantSettingsKeys.skills })
        },
        onError: (error) => toast.error(apiErrorMessage(error, "Não foi possível instalar a skill.")),
    })
}

/** Liga/desliga com resposta otimista e reversão. */
export function useToggleAssistantSkill() {
    const queryClient = useQueryClient()
    return useMutation({
        mutationFn: async ({ id, enabled }: { id: string; enabled: boolean }) => data(await api.patch<{ data: AssistantSkillDto }>(`/ai/assistant/skills/${id}`, { enabled })),
        onMutate: async ({ id, enabled }) => {
            await queryClient.cancelQueries({ queryKey: assistantSettingsKeys.skills })
            const previous = queryClient.getQueryData<AssistantSkillDto[]>(assistantSettingsKeys.skills)
            queryClient.setQueryData<AssistantSkillDto[]>(assistantSettingsKeys.skills, (list) => (list ?? []).map((item) => (item.id === id ? { ...item, enabled } : item)))
            return { previous }
        },
        onError: (error, _input, context) => {
            if (context?.previous) queryClient.setQueryData(assistantSettingsKeys.skills, context.previous)
            toast.error(apiErrorMessage(error, "Não foi possível alterar a skill."))
        },
    })
}

export function useDeleteAssistantSkill() {
    const queryClient = useQueryClient()
    return useMutation({
        mutationFn: async (id: string) => api.delete(`/ai/assistant/skills/${id}`),
        onSuccess: () => {
            toast.success("Skill excluída")
            void queryClient.invalidateQueries({ queryKey: assistantSettingsKeys.skills })
        },
        onError: (error) => toast.error(apiErrorMessage(error, "Não foi possível excluir a skill.")),
    })
}

/** MCPs e skills alterados em outra aba ou por outra pessoa (canal da integração de IA). */
export function useAssistantCatalogRealtime() {
    const queryClient = useQueryClient()
    useEffect(() => {
        if (!isPusherClientAvailable()) return
        const name = integrationChannel("ai")
        const channel = acquireChannel(name)
        const onChange = (payload: { kind?: string }) => void queryClient.invalidateQueries({ queryKey: payload?.kind === "skill" ? assistantSettingsKeys.skills : assistantSettingsKeys.mcp })
        channel.bind(ASSISTANT_CATALOG_UPDATED_EVENT, onChange)
        return () => {
            channel.unbind(ASSISTANT_CATALOG_UPDATED_EVENT, onChange)
            releaseChannel(name)
        }
    }, [queryClient])
}
