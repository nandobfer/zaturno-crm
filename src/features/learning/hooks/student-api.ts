import { api } from "@/lib/api"
import type { ApiResponse } from "@/lib/types/api"
import type { PositionPayload } from "../schemas/student.schema"
import type {
    CompletedLessonDto,
    ResetProgressDto,
    StudentCatalogDto,
    StudentCourseDto,
    StudentHomeDto,
    StudentLessonDetailDto,
    StudentProgressDto,
} from "../student-types"

/** Chamadas HTTP da área dos alunos (axios do projeto, `baseURL: '/api'`). Sem toast nem tratamento de erro. */

function unwrap<T>(response: { data: ApiResponse<T> }): T {
    if (response.data.data === undefined) throw new Error(response.data.error ?? "Resposta inválida")
    return response.data.data
}

const ME = "/learning/me"

export interface HomeParams {
    empresa?: string | null
    tela?: string | null
}

export const studentApi = {
    catalog: async () => unwrap(await api.get<ApiResponse<StudentCatalogDto>>(`${ME}/catalog`)),
    home: async ({ empresa, tela }: HomeParams) =>
        unwrap(await api.get<ApiResponse<StudentHomeDto>>(`${ME}/home`, { params: { ...(empresa ? { empresa } : {}), ...(tela ? { tela } : {}) } })),
    course: async (slug: string) => unwrap(await api.get<ApiResponse<StudentCourseDto>>(`${ME}/courses/${slug}`)),
    lesson: async (slug: string, aulaId: string) => unwrap(await api.get<ApiResponse<StudentLessonDetailDto>>(`${ME}/courses/${slug}/lessons/${aulaId}`)),
    completed: async () => unwrap(await api.get<ApiResponse<CompletedLessonDto[]>>(`${ME}/completed`)),
    savePosition: async (aulaId: string, payload: PositionPayload) => unwrap(await api.put<ApiResponse<StudentProgressDto>>(`${ME}/progress/${aulaId}`, payload)),
    complete: async (aulaId: string) => unwrap(await api.post<ApiResponse<StudentProgressDto>>(`${ME}/progress/${aulaId}/complete`)),
    uncomplete: async (aulaId: string) => unwrap(await api.post<ApiResponse<StudentProgressDto>>(`${ME}/progress/${aulaId}/uncomplete`)),
    reset: async () => unwrap(await api.post<ApiResponse<ResetProgressDto>>(`${ME}/progress/reset`)),
}

/**
 * Última gravação ao sair da página (fechar a aba, trocar de página): o axios não tem `keepalive`, então esta é a
 * única chamada que usa `fetch` — com `keepalive`, o envio termina mesmo com a página descarregando. Falha é ignorada
 * (a gravação a cada 10 s e ao pausar já cobrem quase tudo).
 */
export function sendPositionOnLeave(aulaId: string, payload: PositionPayload): void {
    try {
        void fetch(`/api${ME}/progress/${aulaId}`, {
            method: "PUT",
            headers: { "content-type": "application/json" },
            body: JSON.stringify(payload),
            keepalive: true,
            credentials: "same-origin",
        }).catch(() => undefined)
    } catch {
        // navegador sem fetch/keepalive: nada a fazer
    }
}
