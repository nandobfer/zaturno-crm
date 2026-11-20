import { dbConnect } from "@/lib/db"
import type { AuthContext } from "@/lib/auth/context"
import { LearningCategory } from "@/lib/db/models/LearningCategory"
import { LearningCourse } from "@/lib/db/models/LearningCourse"
import { LearningLesson } from "@/lib/db/models/LearningLesson"
import { LearningProgress } from "@/lib/db/models/LearningProgress"
import { getFileUrl } from "@/lib/storage/s3"
import { STUDENT_VIDEO_URL_TTL_SECONDS } from "../constants"
import type { CompletedLessonDto, StudentCatalogDto, StudentCourseDto, StudentLessonDetailDto, StudentLessonDto, StudentProgressDto } from "../student-types"
import { log, idOf, signedUrl, studentNotFound } from "./shared"
import { resolveStudentViewer, viewerCanSee } from "./student-viewer"
import type { CourseRow, LessonRow } from "./dto"

/**
 * Catálogo da área dos alunos. Só entra o que a pessoa pode ver: curso PUBLICADO, com ao menos uma aula
 * PUBLICADA e liberado por `canSeeCourse` (empresa E perfil). As aulas vêm na ordem do painel.
 * Curso inexistente, não publicado, não liberado e aula de outro curso são indistinguíveis (`studentNotFound`).
 */

interface ProgressRow {
    aulaId: unknown
    posicaoSegundos?: number
    maisAdianteSegundos?: number
    concluida?: boolean
    concluidaEm?: Date | null
    updatedAt?: Date | null
}

export interface LoadedCourse {
    dto: StudentCourseDto
    row: CourseRow
    lessonRows: Map<string, LessonRow>
}

export interface LoadedCatalog {
    courses: LoadedCourse[]
    categories: Array<{ id: string; nome: string; ativa: boolean }>
}

export const toProgressDto = (row: ProgressRow | null | undefined): StudentProgressDto | null =>
    row
        ? {
              posicaoSegundos: row.posicaoSegundos ?? 0,
              maisAdianteSegundos: row.maisAdianteSegundos ?? 0,
              concluida: Boolean(row.concluida),
              concluidaEm: row.concluidaEm ? new Date(row.concluidaEm).toISOString() : null,
              atualizadoEm: row.updatedAt ? new Date(row.updatedAt).toISOString() : null,
          }
        : null

/** Assina cada chave uma vez só (a capa do curso costuma ser a de uma aula). */
function createSigner() {
    const cache = new Map<string, Promise<string | null>>()
    return (key: string | null | undefined) => {
        if (!key) return Promise.resolve(null)
        const hit = cache.get(key) ?? signedUrl(key)
        cache.set(key, hit)
        return hit
    }
}

export async function loadVisibleCatalog(auth: AuthContext): Promise<LoadedCatalog> {
    await dbConnect()
    const viewer = await resolveStudentViewer(auth)
    const [courseRows, categoryRows] = await Promise.all([
        LearningCourse.find({ status: "publicado" }).sort({ ordem: 1, createdAt: 1 }).lean() as unknown as Promise<CourseRow[]>,
        LearningCategory.find().lean() as unknown as Promise<Array<{ _id: unknown; nome: string; ativa: boolean }>>,
    ])
    const categories = categoryRows.map((row) => ({ id: idOf(row._id), nome: row.nome, ativa: row.ativa !== false }))
    const released = courseRows.filter((row) => viewerCanSee(row, viewer))
    if (released.length === 0) return { courses: [], categories }

    const lessonRows = (await LearningLesson.find({ cursoId: { $in: released.map((row) => row._id) }, status: "publicada" })
        .sort({ ordem: 1 })
        .lean()) as unknown as LessonRow[]
    const progressRows = lessonRows.length
        ? ((await LearningProgress.find({ userId: auth.userId, aulaId: { $in: lessonRows.map((row) => row._id) } }).lean()) as unknown as ProgressRow[])
        : []
    const progressByLesson = new Map(progressRows.map((row) => [idOf(row.aulaId), row]))
    const lessonsByCourse = new Map<string, LessonRow[]>()
    for (const lesson of lessonRows) lessonsByCourse.set(idOf(lesson.cursoId), [...(lessonsByCourse.get(idOf(lesson.cursoId)) ?? []), lesson])

    const sign = createSigner()
    const categoryName = new Map(categories.map((category) => [category.id, category.nome]))
    const courses: LoadedCourse[] = []
    for (const row of released) {
        const lessons = lessonsByCourse.get(idOf(row._id)) ?? []
        if (lessons.length === 0) continue
        const first = lessons[0]!
        const aulas: StudentLessonDto[] = await Promise.all(
            lessons.map(async (lesson) => ({
                id: idOf(lesson._id),
                cursoId: idOf(row._id),
                cursoSlug: row.slug,
                cursoTitulo: row.titulo,
                ordem: lesson.ordem,
                titulo: lesson.titulo ?? "",
                descricao: lesson.descricao ?? "",
                aprendizados: (lesson.aprendizados ?? []).map((item) => ({ titulo: item.titulo ?? "", detalhe: item.detalhe ?? "" })),
                telas: lesson.telas ?? [],
                duracaoSegundos: lesson.video?.duracaoSegundos ?? 0,
                capaUrl: await sign(lesson.capa?.key ?? lesson.quadroKey),
                progresso: toProgressDto(progressByLesson.get(idOf(lesson._id))),
            })),
        )
        const dto: StudentCourseDto = {
            id: idOf(row._id),
            slug: row.slug,
            titulo: row.titulo,
            descricao: row.descricao ?? "",
            categoriaId: idOf(row.categoriaId),
            categoriaNome: categoryName.get(idOf(row.categoriaId)) ?? "",
            icone: row.icone ?? "",
            capaUrl: await sign(row.capa?.key ?? first.capa?.key ?? first.quadroKey),
            boasVindas: Boolean(row.boasVindas),
            ordem: row.ordem,
            aulas,
        }
        courses.push({ dto, row, lessonRows: new Map(lessons.map((lesson) => [idOf(lesson._id), lesson])) })
    }
    return { courses, categories }
}

export async function getStudentCatalog(auth: AuthContext): Promise<StudentCatalogDto> {
    const catalog = await loadVisibleCatalog(auth)
    const used = new Set(catalog.courses.map((course) => course.dto.categoriaId))
    return {
        cursos: catalog.courses.map((course) => course.dto),
        categorias: catalog.categories.filter((category) => category.ativa && used.has(category.id)).map(({ id, nome }) => ({ id, nome })),
    }
}

export async function getStudentCourse(auth: AuthContext, slug: string): Promise<StudentCourseDto> {
    const catalog = await loadVisibleCatalog(auth)
    const found = catalog.courses.find((course) => course.dto.slug === slug.toLowerCase())
    if (!found) throw studentNotFound()
    return found.dto
}

async function signedVideoUrl(key: string | null | undefined): Promise<string | null> {
    if (!key) return null
    try {
        return await getFileUrl(key, { audience: "browser", expiresIn: STUDENT_VIDEO_URL_TTL_SECONDS })
    } catch (error) {
        log().warn({ err: error }, "[learning] Falha ao assinar a URL do vídeo")
        return null
    }
}

/** Aula do curso do endereço; a URL do vídeo só é assinada depois de confirmar que a pessoa vê o curso. */
export async function getStudentLesson(auth: AuthContext, slug: string, aulaId: string): Promise<StudentLessonDetailDto> {
    const catalog = await loadVisibleCatalog(auth)
    const course = catalog.courses.find((item) => item.dto.slug === slug.toLowerCase())
    const aula = course?.dto.aulas.find((item) => item.id === aulaId)
    const row = course?.lessonRows.get(aulaId)
    if (!course || !aula || !row) throw studentNotFound()
    return {
        curso: course.dto,
        aula,
        capitulos: [...(row.capitulos ?? [])].sort((a, b) => a.inicioSegundos - b.inicioSegundos).map((chapter) => ({ titulo: chapter.titulo, inicioSegundos: chapter.inicioSegundos })),
        videoUrl: await signedVideoUrl(row.video?.key),
    }
}

/** Aulas concluídas dos cursos liberados, da mais recente para a mais antiga. */
export async function listCompleted(auth: AuthContext): Promise<CompletedLessonDto[]> {
    const catalog = await loadVisibleCatalog(auth)
    const items: CompletedLessonDto[] = []
    for (const { dto } of catalog.courses) {
        for (const aula of dto.aulas) {
            if (aula.progresso?.concluida && aula.progresso.concluidaEm) {
                items.push({ aulaId: aula.id, cursoSlug: dto.slug, cursoTitulo: dto.titulo, titulo: aula.titulo, concluidaEm: aula.progresso.concluidaEm })
            }
        }
    }
    return items.sort((a, b) => Date.parse(b.concluidaEm) - Date.parse(a.concluidaEm))
}
