"use client"

import { useMutation, useQueryClient, type QueryKey } from "@tanstack/react-query"
import { toast } from "sonner"
import { apiErrorMessage } from "@/lib/api"
import type { CategoryUpdateInput, CourseAccessChange, CourseDataInput, CourseCreateInput, LessonContentInput } from "../schemas/learning.schema"
import type { AccessOptionsDto, CourseDetailDto, CourseListItemDto, LessonDto } from "../types"
import { activeRoleIds } from "../utils/access-matrix"
import { learningApi } from "./learning-api"
import { markRenamed } from "./course-renames"
import { learningKeys } from "./learning-keys"

/** Mutações do painel de cursos. Ordem e acesso são otimistas, com reversão e toast quando o servidor recusa. */

function useInvalidate() {
    const queryClient = useQueryClient()
    return () => void queryClient.invalidateQueries({ queryKey: learningKeys.all })
}

/** Aplica `update` ao cache e devolve o valor anterior para a reversão. */
function useOptimistic() {
    const queryClient = useQueryClient()
    return async function apply<T>(key: QueryKey, update: (current: T) => T) {
        await queryClient.cancelQueries({ queryKey: key })
        const previous = queryClient.getQueryData<T>(key)
        if (previous !== undefined) queryClient.setQueryData<T>(key, update(previous))
        return { key, previous }
    }
}

export function useCategoryMutations() {
    const invalidate = useInvalidate()
    return {
        create: useMutation({ mutationFn: learningApi.createCategory, onSuccess: invalidate }),
        update: useMutation({ mutationFn: ({ id, input }: { id: string; input: CategoryUpdateInput }) => learningApi.updateCategory(id, input), onSuccess: invalidate }),
    }
}

export function useCourseMutations(slug?: string) {
    const invalidate = useInvalidate()
    const queryClient = useQueryClient()
    const optimistic = useOptimistic()
    const setDetail = (course: CourseDetailDto) => {
        queryClient.setQueryData(learningKeys.course(course.slug), course)
        invalidate()
    }
    return {
        create: useMutation({ mutationFn: (input: CourseCreateInput) => learningApi.createCourse(input), onSuccess: setDetail }),
        update: useMutation({
            mutationFn: (input: CourseDataInput) => learningApi.updateCourse(slug!, input),
            onSuccess: (course) => {
                // Antes de invalidar: o endereço antigo vai devolver 404 e a tela não deve piscar "Curso não encontrado".
                if (course.slug !== slug) markRenamed(slug!)
                setDetail(course)
            },
        }),
        action: useMutation({ mutationFn: (action: "publish" | "archive" | "restore") => learningApi.courseAction(slug!, action), onSuccess: setDetail }),
        remove: useMutation({ mutationFn: () => learningApi.deleteCourse(slug!), onSuccess: invalidate }),
        resetCover: useMutation({ mutationFn: () => learningApi.resetCourseCover(slug!), onSuccess: setDetail }),
        confirmCover: useMutation({ mutationFn: (v: { key: string; nomeArquivo: string }) => learningApi.confirmCourseCover(slug!, v.key, v.nomeArquivo), onSuccess: setDetail }),
        reorder: useMutation({
            mutationFn: (ids: string[]) => learningApi.reorderCourses(ids),
            onMutate: (ids) =>
                optimistic<CourseListItemDto[]>(learningKeys.courses(), (courses) => {
                    const byId = new Map(courses.map((course) => [course.id, course]))
                    return ids.map((id) => byId.get(id)).filter((course): course is CourseListItemDto => Boolean(course))
                }),
            onError: (error, _ids, context) => {
                if (context?.previous) queryClient.setQueryData(context.key, context.previous)
                toast.error(apiErrorMessage(error, "Não foi possível mudar a ordem."))
            },
            onSettled: invalidate,
        }),
        /** Marcação de acesso: grava na hora (otimista, com reversão). */
        access: useMutation({
            mutationFn: (change: CourseAccessChange) => learningApi.changeAccess(slug!, change),
            onMutate: (change) =>
                optimistic<CourseDetailDto>(learningKeys.course(slug!), (course) => {
                    if (change.tipo === "todas") return { ...course, empresas: { todas: change.marcado, ids: course.empresas.ids } }
                    if (change.tipo === "combinacao") {
                        // Bloquear = criar a exceção; devolver o acesso = tirá-la.
                        const others = course.excecoes.filter((item) => !(item.empresaId === change.empresaId && item.perfilId === change.perfilId))
                        return { ...course, excecoes: change.marcado ? others : [...others, { empresaId: change.empresaId, perfilId: change.perfilId }] }
                    }
                    if (change.tipo === "perfis") {
                        // Desmarcar todos apaga todas as exceções (elas só existem com o perfil liberado).
                        if (!change.marcado) return { ...course, perfis: [], excecoes: [] }
                        // Marcar todos: os perfis ativos (fora o Administrador) que já estão no cache de empresas/perfis, somados aos marcados.
                        // Sem esse cache, a tela espera a resposta (`onSuccess`), que traz o resultado do servidor.
                        const options = queryClient.getQueryData<AccessOptionsDto>(learningKeys.accessOptions())
                        return options ? { ...course, perfis: [...new Set([...course.perfis, ...activeRoleIds(options.roles)])] } : course
                    }
                    const key = change.tipo === "empresa" ? "empresas" : "perfis"
                    const current = change.tipo === "empresa" ? course.empresas.ids : course.perfis
                    const next = change.marcado ? [...new Set([...current, change.id])] : current.filter((id) => id !== change.id)
                    // Tirar uma empresa ou um perfil apaga as exceções dele.
                    const excecoes = change.marcado ? course.excecoes : course.excecoes.filter((item) => (key === "empresas" ? item.empresaId : item.perfilId) !== change.id)
                    return key === "empresas" ? { ...course, empresas: { todas: false, ids: next }, excecoes } : { ...course, perfis: next, excecoes }
                }),
            onError: (error, _change, context) => {
                if (context?.previous) queryClient.setQueryData(context.key, context.previous)
                toast.error(apiErrorMessage(error, "Não foi possível mudar o acesso."))
            },
            onSuccess: setDetail,
        }),
    }
}

export function useLessonMutations(slug: string) {
    const invalidate = useInvalidate()
    const queryClient = useQueryClient()
    const optimistic = useOptimistic()
    const saved = (lesson: LessonDto) => {
        invalidate()
        return lesson
    }
    return {
        create: useMutation({ mutationFn: (content: LessonContentInput) => learningApi.createLesson(slug, content), onSuccess: saved }),
        update: useMutation({ mutationFn: ({ id, content }: { id: string; content: LessonContentInput }) => learningApi.updateLesson(id, content), onSuccess: saved }),
        publish: useMutation({ mutationFn: ({ id, content }: { id: string; content?: LessonContentInput }) => learningApi.publishLesson(id, content), onSuccess: saved }),
        action: useMutation({ mutationFn: ({ id, action }: { id: string; action: "unpublish" | "archive" | "restore" }) => learningApi.lessonAction(id, action), onSuccess: saved }),
        remove: useMutation({ mutationFn: (id: string) => learningApi.deleteLesson(id), onSuccess: invalidate }),
        resetCover: useMutation({ mutationFn: (id: string) => learningApi.resetLessonCover(id), onSuccess: saved }),
        confirmCover: useMutation({ mutationFn: (v: { id: string; key: string; nomeArquivo: string }) => learningApi.confirmLessonCover(v.id, v.key, v.nomeArquivo), onSuccess: saved }),
        reorder: useMutation({
            mutationFn: (ids: string[]) => learningApi.reorderLessons(slug, ids),
            onMutate: (ids) =>
                optimistic<LessonDto[]>(learningKeys.lessons(slug), (lessons) => {
                    const byId = new Map(lessons.map((lesson) => [lesson.id, lesson]))
                    return ids.map((id) => byId.get(id)).filter((lesson): lesson is LessonDto => Boolean(lesson))
                }),
            onError: (error, _ids, context) => {
                if (context?.previous) queryClient.setQueryData(context.key, context.previous)
                toast.error(apiErrorMessage(error, "Não foi possível mudar a ordem."))
            },
            onSettled: invalidate,
        }),
    }
}
