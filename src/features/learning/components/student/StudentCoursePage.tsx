"use client"

import Link from "next/link"
import axios from "axios"
import { Button } from "@/components/zaturno/button"
import { Card } from "@/components/zaturno/card"
import { Skeleton } from "@/components/zaturno/skeleton"
import { ErrorState } from "@/components/feedback/ErrorState"
import { PageHeader } from "@/features/layout/components/PageHeader"
import { useDocumentTitle } from "@/features/layout/hooks/useDocumentTitle"
import { useStudentCourse } from "../../hooks/useStudentQueries"
import type { StudentCourseDto } from "../../student-types"
import { formatTotalDuration } from "../../utils/lessons-count-label"
import { courseStatsLine, progressLabel } from "../../utils/student-labels"
import { completedCount, courseCta, coursePercent, totalDurationSeconds } from "../../utils/student-progress"
import { CourseProgressBar } from "./CourseProgressBar"
import { StudentLessonList } from "./StudentLessonList"
import { StudentNotFound } from "./StudentNotFound"
import { COURSES_LIST_PATH, lessonHref } from "./student-paths"

/** Tela do curso: dados, progresso, botão principal (Começar, Continuar ou Rever) e as aulas em ordem. */
export function StudentCoursePage({ slug }: { slug: string }) {
    const { data: course, isLoading, error, refetch } = useStudentCourse(slug)
    useDocumentTitle(course?.titulo)

    if (isLoading) return <Skeleton shape="rect" height="24rem" />
    // Curso inexistente, não publicado ou não liberado: a MESMA página, mesmo com dado em cache (acesso retirado agora).
    if (axios.isAxiosError(error) && error.response?.status === 404) return <StudentNotFound />
    if (!course) return <ErrorState title="Não foi possível carregar o curso" onRetry={() => void refetch()} />
    return <CourseView course={course} />
}

function CourseView({ course }: { course: StudentCourseDto }) {
    const done = completedCount(course.aulas)
    const duration = totalDurationSeconds(course.aulas)
    const cta = courseCta(course.aulas)

    return (
        <div className="space-y-6">
            <PageHeader
                title={course.titulo}
                trail={{ label: "Cursos", href: COURSES_LIST_PATH }}
                description={course.descricao || undefined}
            >
                <p className="text-body text-subtle">{courseStatsLine(course.categoriaNome, course.aulas.length, duration > 0 ? formatTotalDuration(duration) : "")}</p>
            </PageHeader>
            <Card
                title="Progresso no curso"
                description={progressLabel(done, course.aulas.length)}
                actions={
                    cta && (
                        <Button asChild appearance="primary">
                            <Link href={lessonHref(course.slug, cta.lesson.id)}>{cta.label}</Link>
                        </Button>
                    )
                }
            >
                <CourseProgressBar percent={coursePercent(course.aulas)} label={`Progresso em ${course.titulo}`} />
            </Card>
            <section aria-labelledby="aulas-do-curso" className="space-y-3">
                <h2 id="aulas-do-curso" className="text-heading-small font-semibold text-default">
                    Aulas do curso
                </h2>
                <StudentLessonList lessons={course.aulas} label="Aulas do curso" showDescription />
            </section>
        </div>
    )
}
