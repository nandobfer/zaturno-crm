"use client"

import { useMutation, useQueryClient } from "@tanstack/react-query"
import { toast } from "sonner"
import { isFieldError } from "@/lib/forms/server-errors"
import { api, apiErrorMessage } from "@/lib/api"
import type { ApiResponse } from "@/lib/types/api"
import { useCompanySlug } from "@/features/companies/hooks/useCompanySlug"
import type { ClientBranchChange, ClientData, ClientUpdate, ContactData, ContactUpdate } from "../schemas"
import type { ClientBranchChangeResult, ClientDetailDto, ContactDto } from "../types"
import { clientKeys, unwrapApi } from "./useClients"

/** Mutações de clientes e contatos, com toasts pt-BR e invalidação das listas. */

export function useCreateClient() {
    const slug = useCompanySlug()
    const queryClient = useQueryClient()
    return useMutation({
        mutationFn: async (input: ClientData) => unwrapApi((await api.post<ApiResponse<ClientDetailDto>>(`/${slug}/clients`, input)).data),
        onSuccess: () => {
            void queryClient.invalidateQueries({ queryKey: clientKeys.all(slug) })
            toast.success("Cliente cadastrado")
        },
        // Erro de um campo (ex.: filial inválida) fica no próprio campo, sem toast.
        onError: (error) => !isFieldError(error) && toast.error(apiErrorMessage(error, "Não foi possível cadastrar o cliente")),
    })
}

export function useUpdateClient(id: string) {
    const slug = useCompanySlug()
    const queryClient = useQueryClient()
    return useMutation({
        mutationFn: async (input: ClientUpdate) => unwrapApi((await api.patch<ApiResponse<ClientDetailDto>>(`/${slug}/clients/${id}`, input)).data),
        onSuccess: () => {
            void queryClient.invalidateQueries({ queryKey: clientKeys.all(slug) })
            toast.success("Cliente atualizado")
        },
        // Erro de um campo (ex.: filial inválida) fica no próprio campo, sem toast.
        onError: (error) => !isFieldError(error) && toast.error(apiErrorMessage(error, "Não foi possível salvar o cliente")),
    })
}

/** Troca a filial do cliente (com o motivo); contatos, leads e conversas vão junto. */
export function useChangeClientBranch(id: string) {
    const slug = useCompanySlug()
    const queryClient = useQueryClient()
    return useMutation({
        mutationFn: async (input: ClientBranchChange) => unwrapApi((await api.patch<ApiResponse<ClientBranchChangeResult>>(`/${slug}/clients/${id}/branch`, input)).data),
        onSuccess: (result) => {
            void queryClient.invalidateQueries({ queryKey: clientKeys.all(slug) })
            toast.success(`Filial alterada para ${result.filialNome}`)
        },
        // Erro de um campo (ex.: filial inválida) fica no próprio campo, sem toast.
        onError: (error) => !isFieldError(error) && toast.error(apiErrorMessage(error, "Não foi possível alterar a filial")),
    })
}

type ContactAction =
    | { type: "add"; input: ContactData }
    | { type: "update"; contactId: string; input: ContactUpdate }
    | { type: "remove"; contactId: string; arquivar?: boolean }

export function useContactMutation(clientId: string) {
    const slug = useCompanySlug()
    const queryClient = useQueryClient()
    return useMutation({
        mutationFn: async (action: ContactAction) => {
            const base = `/${slug}/clients/${clientId}/contacts`
            if (action.type === "add") return unwrapApi((await api.post<ApiResponse<ContactDto[]>>(base, action.input)).data)
            if (action.type === "update") return unwrapApi((await api.patch<ApiResponse<ContactDto[]>>(`${base}/${action.contactId}`, action.input)).data)
            return unwrapApi((await api.delete<ApiResponse<ContactDto[]>>(`${base}/${action.contactId}`)).data)
        },
        onSuccess: (contatos, action) => {
            // A resposta não traz a conversa de cada contato (ela respeita o escopo de quem vê): mantém a já conhecida até a ficha refazer.
            queryClient.setQueryData<ClientDetailDto>(clientKeys.detail(slug, clientId), (current) =>
                current ? { ...current, contatos: contatos.map((contato) => ({ ...contato, conversaId: current.contatos.find((item) => item.id === contato.id)?.conversaId ?? null })) } : current,
            )
            void queryClient.invalidateQueries({ queryKey: clientKeys.all(slug) })
            toast.success(action.type === "add" ? "Contato adicionado" : action.type === "update" ? "Contato atualizado" : action.arquivar ? "Contato arquivado" : "Contato removido")
        },
        // Erro de um campo (ex.: celular de outro contato) fica no próprio campo, sem toast.
        onError: (error) => !isFieldError(error) && toast.error(apiErrorMessage(error, "Não foi possível salvar o contato")),
    })
}
