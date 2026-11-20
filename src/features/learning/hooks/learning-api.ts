import { api } from "@/lib/api"
import type { ApiResponse } from "@/lib/types/api"
import type { CategoryCreateInput, CategoryUpdateInput, CourseAccessChange, CourseCreateInput, CourseDataInput, LessonContentInput } from "../schemas/learning.schema"
import type { AccessOptionsDto, CourseDetailDto, CourseListItemDto, LessonDto, RoleCoursesDto, VideoStartDto } from "../types"
import type { CategoryDto } from "../services/category-service"

/** Chamadas HTTP do painel de cursos (axios do projeto, `baseURL: '/api'`). Sem toast nem tratamento de erro. */

function unwrap<T>(response: { data: ApiResponse<T> }): T {
    if (response.data.data === undefined) throw new Error(response.data.error ?? "Resposta inválida")
    return response.data.data
}

const L = "/learning"

export const learningApi = {
    categories: async () => unwrap(await api.get<ApiResponse<CategoryDto[]>>(`${L}/categories`)),
    createCategory: async (input: CategoryCreateInput) => unwrap(await api.post<ApiResponse<CategoryDto>>(`${L}/categories`, input)),
    updateCategory: async (id: string, input: CategoryUpdateInput) => unwrap(await api.patch<ApiResponse<CategoryDto>>(`${L}/categories/${id}`, input)),
    accessOptions: async () => unwrap(await api.get<ApiResponse<AccessOptionsDto>>(`${L}/access-options`)),

    courses: async () => unwrap(await api.get<ApiResponse<CourseListItemDto[]>>(`${L}/courses`)),
    course: async (slug: string) => unwrap(await api.get<ApiResponse<CourseDetailDto>>(`${L}/courses/${slug}`)),
    createCourse: async (input: CourseCreateInput) => unwrap(await api.post<ApiResponse<CourseDetailDto>>(`${L}/courses`, input)),
    updateCourse: async (slug: string, input: CourseDataInput) => unwrap(await api.patch<ApiResponse<CourseDetailDto>>(`${L}/courses/${slug}`, input)),
    deleteCourse: async (slug: string) => unwrap(await api.delete<ApiResponse<{ id: string }>>(`${L}/courses/${slug}`)),
    reorderCourses: async (ids: string[]) => unwrap(await api.patch<ApiResponse<{ ids: string[] }>>(`${L}/course-order`, { ids })),
    courseAction: async (slug: string, action: "publish" | "archive" | "restore") => unwrap(await api.post<ApiResponse<CourseDetailDto>>(`${L}/courses/${slug}/${action}`)),
    changeAccess: async (slug: string, change: CourseAccessChange) => unwrap(await api.patch<ApiResponse<CourseDetailDto>>(`${L}/courses/${slug}/access`, change)),

    lessons: async (slug: string) => unwrap(await api.get<ApiResponse<LessonDto[]>>(`${L}/courses/${slug}/lessons`)),
    createLesson: async (slug: string, content: LessonContentInput) => unwrap(await api.post<ApiResponse<LessonDto>>(`${L}/courses/${slug}/lessons`, content)),
    updateLesson: async (id: string, content: LessonContentInput) => unwrap(await api.patch<ApiResponse<LessonDto>>(`${L}/lessons/${id}`, content)),
    deleteLesson: async (id: string) => unwrap(await api.delete<ApiResponse<{ id: string }>>(`${L}/lessons/${id}`)),
    reorderLessons: async (slug: string, ids: string[]) => unwrap(await api.patch<ApiResponse<{ ids: string[] }>>(`${L}/courses/${slug}/lessons/order`, { ids })),
    publishLesson: async (id: string, content?: LessonContentInput) => unwrap(await api.post<ApiResponse<LessonDto>>(`${L}/lessons/${id}/publish`, content ?? {})),
    lessonAction: async (id: string, action: "unpublish" | "archive" | "restore") => unwrap(await api.post<ApiResponse<LessonDto>>(`${L}/lessons/${id}/${action}`)),
    viewers: async (id: string) => unwrap(await api.get<ApiResponse<{ count: number }>>(`${L}/lessons/${id}/viewers`)),

    presignCover: async (target: { slug: string } | { lessonId: string }, mimeType: string, tamanho: number) => {
        const path = "slug" in target ? `${L}/courses/${target.slug}/cover` : `${L}/lessons/${target.lessonId}/cover`
        return unwrap(await api.post<ApiResponse<{ uploadUrl: string; key: string }>>(path, { acao: "presign", mimeType, tamanho }))
    },
    confirmCourseCover: async (slug: string, key: string, nomeArquivo: string) =>
        unwrap(await api.post<ApiResponse<CourseDetailDto>>(`${L}/courses/${slug}/cover`, { acao: "confirm", key, nomeArquivo })),
    resetCourseCover: async (slug: string) => unwrap(await api.delete<ApiResponse<CourseDetailDto>>(`${L}/courses/${slug}/cover`)),
    confirmLessonCover: async (id: string, key: string, nomeArquivo: string) =>
        unwrap(await api.post<ApiResponse<LessonDto>>(`${L}/lessons/${id}/cover`, { acao: "confirm", key, nomeArquivo })),
    resetLessonCover: async (id: string) => unwrap(await api.delete<ApiResponse<LessonDto>>(`${L}/lessons/${id}/cover`)),

    videoStart: async (input: { cursoSlug: string; aulaId?: string; nomeArquivo: string; tamanho: number; confirmaTroca?: boolean }) =>
        unwrap(await api.post<ApiResponse<VideoStartDto>>(`${L}/video/start`, { ...input, mimeType: "video/mp4" })),
    videoParts: async (key: string, uploadId: string, partNumbers: number[]) =>
        unwrap(await api.post<ApiResponse<{ urls: Array<{ partNumber: number; url: string }> }>>(`${L}/video/parts`, { key, uploadId, partNumbers })),
    videoComplete: async (input: {
        cursoSlug: string
        aulaId: string
        key: string
        uploadId: string
        parts: Array<{ partNumber: number; etag: string }>
        nomeArquivo: string
        duracaoSegundos: number
        quadroKey?: string
    }) => unwrap(await api.post<ApiResponse<LessonDto>>(`${L}/video/complete`, input)),
    videoAbort: async (key: string, uploadId: string, frameKey?: string) => unwrap(await api.post<ApiResponse<{ ok: true }>>(`${L}/video/abort`, { key, uploadId, frameKey })),

    roleCourses: async (roleId: string) => unwrap(await api.get<ApiResponse<RoleCoursesDto>>(`/roles/${roleId}/learning-courses`)),
    setRoleCourses: async (roleId: string, change: { adicionar: string[]; remover: string[] }) =>
        unwrap(await api.put<ApiResponse<{ adicionados: string[]; removidos: string[] }>>(`/roles/${roleId}/learning-courses`, change)),
}
