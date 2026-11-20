import type { Types } from "mongoose"
import { dbConnect } from "@/lib/db"
import type { AuthContext } from "@/lib/auth/context"
import { LearningCourse } from "@/lib/db/models/LearningCourse"
import { LearningLesson } from "@/lib/db/models/LearningLesson"
import type { CourseRow, LessonRow } from "./dto"
import { idOf, studentNotFound, toObjectId } from "./shared"
import { resolveStudentViewer, viewerCanSee } from "./student-viewer"

/**
 * Verificações leves de visibilidade para as gravações de progresso (sem montar o catálogo nem assinar URLs):
 * a posição do vídeo é gravada a cada poucos segundos. Mesma regra do catálogo: curso publicado, aula publicada
 * e curso liberado para a pessoa; qualquer falha é o mesmo 404.
 */

const OBJECT_ID = /^[0-9a-fA-F]{24}$/

export interface VisibleLesson {
    lesson: LessonRow
    course: CourseRow
}

export async function findVisibleLesson(auth: AuthContext, aulaId: string): Promise<VisibleLesson> {
    if (!OBJECT_ID.test(aulaId)) throw studentNotFound()
    await dbConnect()
    const lesson = (await LearningLesson.findOne({ _id: toObjectId(aulaId), status: "publicada" }).lean()) as unknown as LessonRow | null
    if (!lesson) throw studentNotFound()
    const course = (await LearningCourse.findOne({ _id: lesson.cursoId, status: "publicado" }).lean()) as unknown as CourseRow | null
    if (!course) throw studentNotFound()
    const viewer = await resolveStudentViewer(auth)
    if (!viewerCanSee(course, viewer)) throw studentNotFound()
    return { lesson, course }
}

/** Ids das aulas publicadas dos cursos que a pessoa vê agora (alvo do "Recomeçar progresso"). */
export async function visibleLessonIds(auth: AuthContext): Promise<Types.ObjectId[]> {
    await dbConnect()
    const viewer = await resolveStudentViewer(auth)
    const courses = (await LearningCourse.find({ status: "publicado" }).lean()) as unknown as CourseRow[]
    const released = courses.filter((course) => viewerCanSee(course, viewer))
    if (released.length === 0) return []
    const lessons = (await LearningLesson.find({ cursoId: { $in: released.map((course) => course._id) }, status: "publicada" }).lean()) as unknown as LessonRow[]
    return lessons.map((lesson) => toObjectId(idOf(lesson._id)))
}
