"use client"

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query"
import { toast } from "sonner"
import { api, apiErrorMessage } from "@/lib/api"
import type { ApiResponse } from "@/lib/types/api"
import { useCompanyRealtime } from "@/lib/pusher/useCompanyRealtime"
import { useCompanySlug } from "@/features/companies/hooks/useCompanySlug"
import { unwrapApi } from "@/features/clients/hooks/useClients"
import { WHATSAPP_NUMBER_EVENT } from "@/features/whatsapp/constants"
import { WHATSAPP_WEB_INSTANCE_EVENT } from "@/features/whatsapp/evolution/constants"
import { whatsAppNumberOptionKeys } from "@/features/whatsapp/numbers/hooks/useWhatsAppNumberOptions"
import type { ReadReceiptFormData } from "@/features/whatsapp/numbers/schemas"
import type { ConnectInstanceInput, CreateInstanceInput, PhoneReplyInput } from "@/features/whatsapp/evolution/schemas"
import type { CreateWhatsAppWebInstanceResult, WhatsAppWebHistorySyncDto, WhatsAppWebInstanceDto, WhatsAppWebInstancesDto } from "@/features/whatsapp/evolution/types"

/** Consulta periódica enquanto aguarda a leitura do QR ou do código (quem só vê não recebe o tempo real). */
export const WAITING_POLL_MS = 8_000

export const whatsAppWebKeys = {
    all: (slug: string) => ["settings", slug, "whatsapp-web"] as const,
    list: (slug: string) => ["settings", slug, "whatsapp-web", "list"] as const,
    instance: (slug: string, id: string) => ["settings", slug, "whatsapp-web", "instance", id] as const,
    sync: (slug: string, id: string) => ["settings", slug, "whatsapp-web", "sync", id] as const,
}

const base = (slug: string) => `/${slug}/settings/whatsapp/web/instances`
type InstanceResponse = { instance: WhatsAppWebInstanceDto }

/** Instâncias de WhatsApp Web da empresa (ZC-47), com a disponibilidade do servidor e o uso do plano. */
export function useWhatsAppWebInstances() {
    const slug = useCompanySlug()
    return useQuery({
        queryKey: whatsAppWebKeys.list(slug),
        queryFn: async () => unwrapApi((await api.get<ApiResponse<WhatsAppWebInstancesDto>>(base(slug))).data),
        enabled: Boolean(slug),
        retry: false,
    })
}

/** Estado ao vivo de uma instância (conexão, perfil, QR); refeito a cada 8 s enquanto aguarda a leitura. */
export function useWhatsAppWebInstance(instanceId: string | null, options: { poll?: boolean } = {}) {
    const slug = useCompanySlug()
    return useQuery({
        queryKey: whatsAppWebKeys.instance(slug, instanceId ?? ""),
        queryFn: async () => unwrapApi((await api.get<ApiResponse<InstanceResponse>>(`${base(slug)}/${instanceId}`)).data).instance,
        enabled: Boolean(slug && instanceId),
        refetchInterval: (query) => (options.poll || query.state.data?.state === "waiting" ? WAITING_POLL_MS : false),
        retry: false,
    })
}

/** Tempo real: estado, QR, perfil, webhook ou sincronização mudaram → refaz a aba, a instância e os seletores. */
export function useWhatsAppWebRealtime() {
    const slug = useCompanySlug()
    const queryClient = useQueryClient()
    useCompanyRealtime({
        [WHATSAPP_WEB_INSTANCE_EVENT]: (payload) => {
            const { instanceId, tipo } = (payload ?? {}) as { instanceId?: string; tipo?: string }
            if (tipo === "sincronizacao" && instanceId) {
                void queryClient.invalidateQueries({ queryKey: whatsAppWebKeys.sync(slug, instanceId) })
                return
            }
            void queryClient.invalidateQueries({ queryKey: whatsAppWebKeys.list(slug) })
            if (instanceId) void queryClient.invalidateQueries({ queryKey: whatsAppWebKeys.instance(slug, instanceId) })
        },
        [WHATSAPP_NUMBER_EVENT]: () => void queryClient.invalidateQueries({ queryKey: whatsAppWebKeys.list(slug) }),
    })
}

/** Troca a instância no cache da lista e da consulta ao vivo e refaz os seletores de número. */
function useApplyInstance() {
    const slug = useCompanySlug()
    const queryClient = useQueryClient()
    return (instance: WhatsAppWebInstanceDto | null, id: string, refreshList = false) => {
        queryClient.setQueryData<WhatsAppWebInstancesDto>(whatsAppWebKeys.list(slug), (current) => {
            if (!current) return current
            const exists = current.instances.some((item) => item.id === id)
            const instances = instance ? (exists ? current.instances.map((item) => (item.id === id ? instance : item)) : [...current.instances, instance]) : current.instances.filter((item) => item.id !== id)
            return { ...current, instances }
        })
        if (instance) queryClient.setQueryData(whatsAppWebKeys.instance(slug, id), instance)
        void queryClient.invalidateQueries({ queryKey: whatsAppNumberOptionKeys.all(slug) })
        // O uso do plano ("N de M") muda ao criar, reativar, desativar ou excluir.
        if (refreshList) void queryClient.invalidateQueries({ queryKey: whatsAppWebKeys.list(slug) })
    }
}

export function useCreateWhatsAppWebInstance() {
    const slug = useCompanySlug()
    const apply = useApplyInstance()
    return useMutation({
        mutationFn: async (input: CreateInstanceInput) => unwrapApi((await api.post<ApiResponse<CreateWhatsAppWebInstanceResult>>(base(slug), input)).data),
        onSuccess: (result) => apply(result.instance, result.instance.id, true),
    })
}

export function useConnectWhatsAppWebInstance(instanceId: string) {
    const slug = useCompanySlug()
    const apply = useApplyInstance()
    return useMutation({
        mutationFn: async (input: ConnectInstanceInput) => unwrapApi((await api.post<ApiResponse<InstanceResponse>>(`${base(slug)}/${instanceId}/connect`, input)).data).instance,
        onSuccess: (instance) => apply(instance, instance.id),
        onError: (error) => toast.error(apiErrorMessage(error, "Não foi possível gerar a conexão. Tente novamente.")),
    })
}

export function useRenameWhatsAppWebInstance(instanceId: string) {
    const slug = useCompanySlug()
    const apply = useApplyInstance()
    return useMutation({
        mutationFn: async (rotulo: string) => unwrapApi((await api.put<ApiResponse<InstanceResponse>>(`${base(slug)}/${instanceId}`, { rotulo })).data).instance,
        onSuccess: (instance) => {
            apply(instance, instance.id)
            toast.success("Instância renomeada.")
        },
    })
}

/** Interruptor "Ativo" com resposta otimista e reversão em caso de falha (inclusive o 409 do limite do plano). */
export function useSetWhatsAppWebInstanceActive() {
    const slug = useCompanySlug()
    const queryClient = useQueryClient()
    const apply = useApplyInstance()
    const key = whatsAppWebKeys.list(slug)
    return useMutation({
        mutationFn: async ({ instance, ativo }: { instance: WhatsAppWebInstanceDto; ativo: boolean }) =>
            unwrapApi((await api.put<ApiResponse<InstanceResponse>>(`${base(slug)}/${instance.id}/active`, { ativo })).data).instance,
        onMutate: async ({ instance, ativo }) => {
            await queryClient.cancelQueries({ queryKey: key })
            const previous = queryClient.getQueryData<WhatsAppWebInstancesDto>(key)
            if (previous) queryClient.setQueryData<WhatsAppWebInstancesDto>(key, { ...previous, instances: previous.instances.map((item) => (item.id === instance.id ? { ...item, ativo } : item)) })
            return { previous }
        },
        onError: (error, _input, context) => {
            if (context?.previous) queryClient.setQueryData(key, context.previous)
            toast.error(apiErrorMessage(error, "Não foi possível alterar a instância."))
        },
        onSuccess: (instance) => {
            apply(instance, instance.id, true)
            toast.success(instance.ativo ? "Instância ativada." : "Instância desativada.")
        },
    })
}

export type InstanceAction = "restart" | "logout" | "delete" | "webhook"

const ACTION_SUCCESS: Record<InstanceAction, string> = {
    restart: "Instância reiniciada.",
    logout: "Instância desconectada.",
    delete: "Instância excluída.",
    webhook: "Webhook registrado.",
}

/** Reiniciar, desconectar, excluir ou tentar de novo o registro do webhook. */
export function useWhatsAppWebInstanceAction() {
    const slug = useCompanySlug()
    const apply = useApplyInstance()
    return useMutation({
        mutationFn: async ({ instance, action }: { instance: WhatsAppWebInstanceDto; action: InstanceAction }) => {
            if (action === "delete") {
                await api.delete(`${base(slug)}/${instance.id}`)
                return { action, id: instance.id, instance: null as WhatsAppWebInstanceDto | null, webhookError: null as string | null }
            }
            if (action === "webhook") {
                const result = unwrapApi((await api.post<ApiResponse<CreateWhatsAppWebInstanceResult>>(`${base(slug)}/${instance.id}/webhook`)).data)
                return { action, id: instance.id, instance: result.instance, webhookError: result.webhook.ok ? null : result.webhook.erro }
            }
            const updated = unwrapApi((await api.post<ApiResponse<InstanceResponse>>(`${base(slug)}/${instance.id}/${action}`)).data).instance
            return { action, id: instance.id, instance: updated, webhookError: null }
        },
        onSuccess: ({ action, id, instance, webhookError }) => {
            apply(instance, id, action === "delete")
            if (webhookError) toast.error(`Não foi possível registrar o webhook: ${webhookError}`)
            else toast.success(ACTION_SUCCESS[action])
        },
        onError: (error) => toast.error(apiErrorMessage(error, "Não foi possível concluir a ação. Tente novamente.")),
    })
}

/** Grava uma opção da instância (confirmação de leitura, resposta pelo celular ou leads) e atualiza o cache. */
function useSaveInstanceOption<T>(instanceId: string, path: string, success: string, failure: string) {
    const slug = useCompanySlug()
    const apply = useApplyInstance()
    return useMutation({
        mutationFn: async (data: T) => unwrapApi((await api.put<ApiResponse<InstanceResponse>>(`${base(slug)}/${instanceId}/${path}`, data)).data).instance,
        onSuccess: (instance) => {
            apply(instance, instance.id)
            toast.success(success)
        },
        onError: (error) => toast.error(apiErrorMessage(error, failure)),
    })
}

export const useSaveInstanceReadReceipt = (instanceId: string) =>
    useSaveInstanceOption<ReadReceiptFormData>(instanceId, "read-receipt", "Confirmação de leitura atualizada.", "Não foi possível salvar a confirmação de leitura.")
export const useSaveInstancePhoneReply = (instanceId: string) =>
    useSaveInstanceOption<PhoneReplyInput>(instanceId, "phone-reply", "Regra de resposta pelo celular salva.", "Não foi possível salvar a regra de resposta pelo celular.")
export const useSaveInstanceLeads = (instanceId: string) =>
    useSaveInstanceOption<{ criaLeads: boolean }>(instanceId, "leads", "Criação de leads atualizada.", "Não foi possível salvar a criação de leads.")

/** Progresso da última sincronização do histórico (consultado a cada 5 s enquanto roda). */
export function useWhatsAppWebHistorySync(instanceId: string) {
    const slug = useCompanySlug()
    return useQuery({
        queryKey: whatsAppWebKeys.sync(slug, instanceId),
        queryFn: async () => unwrapApi((await api.get<ApiResponse<{ sync: WhatsAppWebHistorySyncDto | null }>>(`${base(slug)}/${instanceId}/history-sync`)).data).sync,
        enabled: Boolean(slug && instanceId),
        refetchInterval: (query) => (query.state.data && (query.state.data.status === "pendente" || query.state.data.status === "executando") ? 5_000 : false),
    })
}

export function useStartWhatsAppWebHistorySync(instanceId: string) {
    const slug = useCompanySlug()
    const queryClient = useQueryClient()
    return useMutation({
        mutationFn: async () => unwrapApi((await api.post<ApiResponse<{ sync: WhatsAppWebHistorySyncDto }>>(`${base(slug)}/${instanceId}/history-sync`)).data).sync,
        onSuccess: (sync) => {
            queryClient.setQueryData(whatsAppWebKeys.sync(slug, instanceId), sync)
            toast.success("Sincronização do histórico iniciada.")
        },
        onError: (error) => toast.error(apiErrorMessage(error, "Não foi possível sincronizar o histórico.")),
    })
}
