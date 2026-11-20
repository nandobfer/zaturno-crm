"use client"

import { useMutation, useQueryClient, type QueryKey } from "@tanstack/react-query"
import { toast } from "sonner"
import { apiErrorMessage } from "@/lib/api"
import type { PositionPayload } from "../schemas/student.schema"
import type { StudentProgressDto } from "../student-types"
import { applyProgressToCache, withCompletion, withServerProgress } from "../utils/student-cache"
import { studentKeys } from "./learning-keys"
import { studentApi } from "./student-api"

/** Mutações da área dos alunos. Marcar/desmarcar conclusão é otimista, com reversão e toast quando o servidor recusa. */

type Snapshot = Array<[QueryKey, unknown]>

function useApplyProgress() {
    const queryClient = useQueryClient()
    return (aulaId: string, patch: Parameters<typeof applyProgressToCache>[2]) =>
        queryClient.setQueriesData({ queryKey: studentKeys.all }, (data: unknown) => applyProgressToCache(data, aulaId, patch))
}

export function useToggleLessonCompletion() {
    const queryClient = useQueryClient()
    const apply = useApplyProgress()
    return useMutation({
        mutationFn: ({ aulaId, concluida }: { aulaId: string; concluida: boolean }) => (concluida ? studentApi.complete(aulaId) : studentApi.uncomplete(aulaId)),
        onMutate: async ({ aulaId, concluida }) => {
            await queryClient.cancelQueries({ queryKey: studentKeys.all })
            const snapshot: Snapshot = queryClient.getQueriesData({ queryKey: studentKeys.all })
            apply(aulaId, withCompletion(concluida))
            return { snapshot }
        },
        onError: (error, _vars, context) => {
            // Reverte para o que estava (a tela anima a volta do botão) e avisa.
            for (const [key, data] of context?.snapshot ?? []) queryClient.setQueryData(key, data)
            toast.error(apiErrorMessage(error, "Não foi possível atualizar a aula. Tente novamente."))
            void queryClient.invalidateQueries({ queryKey: studentKeys.all })
        },
        onSuccess: (progress, { aulaId }) => apply(aulaId, withServerProgress(progress)),
        onSettled: () => {
            void queryClient.invalidateQueries({ queryKey: studentKeys.homeAll() })
            void queryClient.invalidateQueries({ queryKey: studentKeys.completed() })
        },
    })
}

/** Posição do vídeo. Sem resposta otimista nem toast: é gravação de fundo; a conclusão automática chega na resposta. */
export function useSaveLessonPosition() {
    const apply = useApplyProgress()
    return useMutation({
        mutationFn: ({ aulaId, ...payload }: PositionPayload & { aulaId: string }) => studentApi.savePosition(aulaId, payload),
        onSuccess: (progress: StudentProgressDto, { aulaId }) => {
            // A tela só precisa saber da conclusão (aviso e botão); a posição não é escrita no cache para o vídeo não ser recarregado.
            if (progress.concluida) apply(aulaId, (current) => (current?.concluida ? current : progress))
        },
    })
}

export function useResetProgress() {
    const queryClient = useQueryClient()
    return useMutation({
        mutationFn: studentApi.reset,
        onSuccess: () => {
            toast.success("Progresso recomeçado.")
            void queryClient.invalidateQueries({ queryKey: studentKeys.all })
        },
        onError: (error) => toast.error(apiErrorMessage(error, "Não foi possível recomeçar o progresso. Tente novamente.")),
    })
}
