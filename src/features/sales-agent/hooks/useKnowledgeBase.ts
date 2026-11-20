"use client"

import { useState } from "react"
import axios from "axios"
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query"
import { toast } from "sonner"
import { api, apiErrorMessage } from "@/lib/api"
import type { ApiResponse } from "@/lib/types/api"
import { useCompanyRealtime } from "@/lib/pusher/useCompanyRealtime"
import { useCompanySlug } from "@/features/companies/hooks/useCompanySlug"
import { unwrapApi } from "@/features/clients/hooks/useClients"
import { KNOWLEDGE_EVENT, KNOWLEDGE_MESSAGES } from "../knowledge/constants"
import type { KnowledgeDecisionInput } from "../knowledge/schemas"
import type { KnowledgeBaseDto, KnowledgeDecisionResultDto, KnowledgeDocumentDto, KnowledgeSuggestionsDto, KnowledgeUploadUrlDto } from "../knowledge/types"
import { salesAgentKeys } from "./useSalesAgent"

/** Base de conhecimento (aba Conhecimento): documentos, envio, ações e revisão das sugestões. */

export const knowledgeKeys = {
    list: (slug: string) => ["sales-agent", slug, "knowledge"] as const,
    suggestions: (slug: string, id: string) => ["sales-agent", slug, "knowledge", id, "suggestions"] as const,
}

const BASE = (slug: string) => `/${slug}/settings/sales-agent/knowledge`

/** Lista dos documentos; enquanto algum lê, confere a cada 15 s (rede para quando o tempo real cai). */
export function useKnowledgeBase() {
    const slug = useCompanySlug()
    return useQuery({
        queryKey: knowledgeKeys.list(slug),
        queryFn: async () => unwrapApi((await api.get<ApiResponse<KnowledgeBaseDto>>(BASE(slug))).data),
        enabled: Boolean(slug),
        refetchInterval: (query) => (query.state.data?.documentos.some((doc) => doc.status === "processando") ? 15_000 : false),
    })
}

/**
 * Tempo real: o servidor avisa a cada passo da leitura (payload só com o id). Ao terminar a leitura
 * (`lido`), quem está na tela vê "{nome} lido. {n} sugestões para revisar.".
 */
export function useKnowledgeRealtime() {
    const slug = useCompanySlug()
    const queryClient = useQueryClient()
    useCompanyRealtime({
        [KNOWLEDGE_EVENT]: (payload) => {
            const documentId = typeof payload.documentId === "string" ? payload.documentId : null
            void queryClient.invalidateQueries({ queryKey: knowledgeKeys.list(slug) }).then(() => {
                if (!payload.lido || !documentId) return
                const doc = queryClient.getQueryData<KnowledgeBaseDto>(knowledgeKeys.list(slug))?.documentos.find((item) => item.id === documentId)
                if (doc) toast.success(KNOWLEDGE_MESSAGES.read(doc.nome, doc.sugestoesPendentes))
            })
            if (documentId) void queryClient.invalidateQueries({ queryKey: knowledgeKeys.suggestions(slug, documentId) })
        },
    })
}

export interface UploadInput {
    file: File
    /** Documento novo: nome e descrição. Troca: o id do documento. */
    nome?: string
    descricao?: string
    documentId?: string
}

/** Envio: URL assinada → PUT direto do navegador ao storage → confirmação (cria ou troca o arquivo). */
export function useUploadKnowledgeDocument() {
    const slug = useCompanySlug()
    const queryClient = useQueryClient()
    const [progress, setProgress] = useState<number | null>(null)
    const mutation = useMutation({
        mutationFn: async (input: UploadInput): Promise<KnowledgeDocumentDto> => {
            setProgress(0)
            const target = unwrapApi((await api.post<ApiResponse<KnowledgeUploadUrlDto>>(`${BASE(slug)}/upload-url`, { documentId: input.documentId ?? null, nome: input.nome, nomeArquivo: input.file.name, tamanho: input.file.size })).data)
            try {
                await axios.put(target.uploadUrl, input.file, {
                    headers: { "Content-Type": target.mimeType },
                    onUploadProgress: (event) => setProgress(event.total ? Math.round((event.loaded / event.total) * 100) : null),
                })
            } catch {
                throw new Error("Não foi possível enviar o arquivo ao storage. Verifique a conexão e tente novamente.")
            }
            if (input.documentId) return unwrapApi((await api.patch<ApiResponse<KnowledgeDocumentDto>>(`${BASE(slug)}/${input.documentId}`, { arquivo: { key: target.key, nomeArquivo: input.file.name } })).data)
            return unwrapApi((await api.post<ApiResponse<KnowledgeDocumentDto>>(BASE(slug), { documentId: target.documentId, key: target.key, nome: input.nome, descricao: input.descricao ?? "", nomeArquivo: input.file.name })).data)
        },
        onSuccess: (doc, input) => {
            void queryClient.invalidateQueries({ queryKey: knowledgeKeys.list(slug) })
            toast.success(input.documentId ? `Arquivo de ${doc.nome} trocado. A IA vai ler de novo.` : `${doc.nome} enviado. A IA está lendo o documento.`)
        },
        onSettled: () => setProgress(null),
    })
    return { ...mutation, progress }
}

/** Aplica uma mudança otimista num documento da lista e devolve como desfazer. */
function useOptimisticDocs() {
    const slug = useCompanySlug()
    const queryClient = useQueryClient()
    const key = knowledgeKeys.list(slug)
    return {
        slug,
        queryClient,
        key,
        async apply(change: (docs: KnowledgeDocumentDto[]) => KnowledgeDocumentDto[]) {
            await queryClient.cancelQueries({ queryKey: key })
            const previous = queryClient.getQueryData<KnowledgeBaseDto>(key)
            if (previous) queryClient.setQueryData<KnowledgeBaseDto>(key, { ...previous, documentos: change(previous.documentos) })
            return { previous }
        },
        restore(context: { previous?: KnowledgeBaseDto } | undefined) {
            if (context?.previous) queryClient.setQueryData(key, context.previous)
        },
    }
}

/** Ativar/inativar com resposta otimista (reverte com toast se falhar). */
export function useToggleKnowledgeDocument() {
    const docs = useOptimisticDocs()
    return useMutation({
        mutationFn: async ({ id, ativo }: { id: string; ativo: boolean }) => unwrapApi((await api.patch<ApiResponse<KnowledgeDocumentDto>>(`${BASE(docs.slug)}/${id}`, { ativo })).data),
        onMutate: ({ id, ativo }) => docs.apply((list) => list.map((doc) => (doc.id === id ? { ...doc, ativo, status: doc.status === "ativo" || doc.status === "inativo" ? (ativo ? "ativo" : "inativo") : doc.status } : doc))),
        onError: (error, _input, context) => {
            docs.restore(context)
            toast.error(apiErrorMessage(error, "Não foi possível alterar o documento."))
        },
        onSuccess: (saved) => {
            docs.queryClient.setQueryData<KnowledgeBaseDto>(docs.key, (current) => (current ? { ...current, documentos: current.documentos.map((doc) => (doc.id === saved.id ? saved : doc)) } : current))
            toast.success(saved.ativo ? `${saved.nome} ativado` : `${saved.nome} inativado: o agente deixa de consultá-lo`)
        },
    })
}

/** Exclusão com resposta otimista: a linha sai na hora e volta, com toast, se falhar. */
export function useDeleteKnowledgeDocument() {
    const docs = useOptimisticDocs()
    return useMutation({
        mutationFn: async (doc: KnowledgeDocumentDto) => unwrapApi((await api.delete<ApiResponse<{ id: string }>>(`${BASE(docs.slug)}/${doc.id}`)).data),
        onMutate: (doc) => docs.apply((list) => list.filter((item) => item.id !== doc.id)),
        onError: (error, _doc, context) => {
            docs.restore(context)
            toast.error(apiErrorMessage(error, "Não foi possível excluir o documento."))
        },
        onSuccess: (_result, doc) => toast.success(`${doc.nome} excluído`),
    })
}

export function useRetryKnowledgeDocument() {
    const docs = useOptimisticDocs()
    return useMutation({
        mutationFn: async (id: string) => unwrapApi((await api.post<ApiResponse<KnowledgeDocumentDto>>(`${BASE(docs.slug)}/${id}/retry`)).data),
        onMutate: (id) => docs.apply((list) => list.map((doc) => (doc.id === id ? { ...doc, status: "processando", leitura: { ...doc.leitura, erro: null } } : doc))),
        onError: (error, _id, context) => {
            docs.restore(context)
            toast.error(apiErrorMessage(error, "Não foi possível tentar de novo."))
        },
        onSuccess: (saved) => toast.success(`A IA vai ler ${saved.nome} de novo.`),
    })
}

export function useKnowledgeSuggestions(documentId: string | null) {
    const slug = useCompanySlug()
    return useQuery({
        queryKey: knowledgeKeys.suggestions(slug, documentId ?? ""),
        queryFn: async () => unwrapApi((await api.get<ApiResponse<KnowledgeSuggestionsDto>>(`${BASE(slug)}/${documentId}/suggestions`)).data),
        enabled: Boolean(slug && documentId),
    })
}

/** Aceitar/recusar: as linhas saem na hora (otimista) e as que falharem voltam com o motivo. */
export function useDecideKnowledgeSuggestions(documentId: string) {
    const slug = useCompanySlug()
    const queryClient = useQueryClient()
    const key = knowledgeKeys.suggestions(slug, documentId)
    return useMutation({
        mutationFn: async (input: KnowledgeDecisionInput) => unwrapApi((await api.post<ApiResponse<KnowledgeDecisionResultDto>>(`${BASE(slug)}/suggestions`, input)).data),
        onMutate: async (input) => {
            await queryClient.cancelQueries({ queryKey: key })
            const previous = queryClient.getQueryData<KnowledgeSuggestionsDto>(key)
            const ids = new Set(input.ids)
            if (previous) queryClient.setQueryData<KnowledgeSuggestionsDto>(key, { ...previous, familias: previous.familias.filter((row) => !ids.has(row.id)), fichas: previous.fichas.filter((row) => !ids.has(row.id)), atributos: previous.atributos.filter((row) => !ids.has(row.id)) })
            return { previous }
        },
        onError: (error, _input, context) => {
            if (context?.previous) queryClient.setQueryData(key, context.previous)
            toast.error(apiErrorMessage(error, "Não foi possível concluir a revisão."))
        },
        onSuccess: (result, input) => {
            if (result.aceitas) toast.success(`${result.aceitas} ${result.aceitas === 1 ? "sugestão aceita" : "sugestões aceitas"}`)
            if (result.recusadas) toast.success(`${result.recusadas} ${result.recusadas === 1 ? "sugestão recusada" : "sugestões recusadas"}`)
            const reasons = [...new Set(result.falhas.map((failure) => failure.motivo))]
            if (reasons.length) toast.warning(`${result.falhas.length} não ${result.falhas.length === 1 ? "pôde" : "puderam"} ser ${input.decisao === "aceitar" ? "aceita(s)" : "recusada(s)"}: ${reasons.join("; ")}`)
        },
        onSettled: () => {
            void queryClient.invalidateQueries({ queryKey: key })
            void queryClient.invalidateQueries({ queryKey: knowledgeKeys.list(slug) })
            void queryClient.invalidateQueries({ queryKey: salesAgentKeys.cards(slug) })
            void queryClient.invalidateQueries({ queryKey: salesAgentKeys.settings(slug) })
        },
    })
}
