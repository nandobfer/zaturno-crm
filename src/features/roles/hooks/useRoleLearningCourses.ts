"use client"

import { useCallback, useMemo, useState } from "react"
import { useQueryClient } from "@tanstack/react-query"
import { toast } from "sonner"
import { apiErrorMessage } from "@/lib/api"
import { learningApi } from "@/features/learning/hooks/learning-api"
import { learningKeys } from "@/features/learning/hooks/learning-keys"
import { useRoleCourses } from "@/features/learning/hooks/useLearningQueries"
import type { IRole } from "../types"

/**
 * Grupo Aprender do formulário de perfil: os cursos que o perfil vê. É a mesma lista `perfis` do curso (aba
 * Acesso), então mudar aqui muda lá. Só em edição, e por rota própria depois do Salvar do perfil
 * (`PUT /api/roles/[id]/learning-courses`), como os membros.
 *
 * O formulário parte de um instantâneo (`initial`) tirado de dado recém-buscado e envia SÓ o que o próprio
 * formulário mudou (`adicionar`/`remover`): se outra pessoa mudou o acesso de um curso enquanto a tela estava
 * aberta, salvar o perfil por outro motivo não desfaz a mudança dela.
 */
const EMPTY: string[] = []

export function useRoleLearningCourses(role?: IRole) {
    const queryClient = useQueryClient()
    const query = useRoleCourses(role?._id)
    const { data } = query
    const [state, setState] = useState<{ initial: string[]; selected: string[] } | null>(null)
    const [saving, setSaving] = useState(false)

    // Parte UMA vez por abertura, e só de dado buscado depois de montar (não do cache antigo): uma atualização em
    // tempo real não descarta a edição em andamento.
    if (state === null && data && query.isSuccess && query.isFetchedAfterMount && !query.isFetching) {
        const marked = data.cursos.filter((course) => course.marcado).map((course) => course.id)
        setState({ initial: marked, selected: marked })
    }
    const ready = state !== null
    const initial = state?.initial ?? EMPTY
    const selected = state?.selected ?? EMPTY

    const change = useMemo(
        () => ({ adicionar: selected.filter((id) => !initial.includes(id)), remover: initial.filter((id) => !selected.includes(id)) }),
        [selected, initial],
    )
    const changed = change.adicionar.length > 0 || change.remover.length > 0

    const toggle = useCallback(
        (courseId: string, marcado: boolean) =>
            setState((current) => (current ? { ...current, selected: marcado ? [...new Set([...current.selected, courseId])] : current.selected.filter((id) => id !== courseId) } : current)),
        [],
    )

    const salvarCursos = useCallback(async () => {
        if (!role || !changed) return true
        setSaving(true)
        try {
            await learningApi.setRoleCourses(role._id, change)
            setState((current) => (current ? { initial: current.selected, selected: current.selected } : current))
            void queryClient.invalidateQueries({ queryKey: learningKeys.all })
            return true
        } catch (error) {
            toast.error(apiErrorMessage(error, "Os cursos do perfil não foram atualizados"))
            return false
        } finally {
            setSaving(false)
        }
    }, [role, changed, change, queryClient])

    return { courses: data?.cursos ?? [], selected, toggle, changed, salvarCursos, isLoading: Boolean(role) && !ready && !query.isError, isError: query.isError && !ready, isSaving: saving }
}
