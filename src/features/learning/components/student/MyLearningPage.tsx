"use client"

import { useState } from "react"
import Link from "next/link"
import { Button } from "@/components/zaturno/button"
import { Card } from "@/components/zaturno/card"
import { Skeleton } from "@/components/zaturno/skeleton"
import { ErrorState } from "@/components/feedback/ErrorState"
import { PageHeader } from "@/features/layout/components/PageHeader"
import { PAGE_TITLES } from "@/features/layout/page-titles"
import { useStudentCatalog, useStudentCompleted } from "../../hooks/useStudentQueries"
import { progressLabel } from "../../utils/student-labels"
import { completedCount, completedEmptyAction, coursePercent } from "../../utils/student-progress"
import { CompletedLessonsList } from "./CompletedLessonsList"
import { CourseProgressBar } from "./CourseProgressBar"
import { ResetProgressDialog } from "./ResetProgressDialog"
import { StudentEmptyState } from "./StudentEmptyState"
import { courseHref } from "./student-paths"

/** Meu aprendizado: progresso em cada curso liberado, aulas concluídas e "Recomeçar progresso". */
export function MyLearningPage() {
    const catalog = useStudentCatalog()
    const completed = useStudentCompleted()
    const [resetting, setResetting] = useState(false)

    if (catalog.isLoading || completed.isLoading) return <Skeleton shape="rect" height="24rem" />
    if (!catalog.data || !completed.data) {
        return <ErrorState title="Não foi possível carregar o seu aprendizado" onRetry={() => void Promise.all([catalog.refetch(), completed.refetch()])} />
    }
    const courses = catalog.data.cursos

    return (
        <div className="space-y-6">
            <PageHeader
                title={PAGE_TITLES.myLearning}
                description="Seu progresso nos cursos."
                actions={
                    courses.length > 0 && (
                        <Button appearance="default" iconBefore="rotate-ccw" onClick={() => setResetting(true)}>
                            Recomeçar progresso
                        </Button>
                    )
                }
            />
            {courses.length === 0 ? (
                <StudentEmptyState />
            ) : (
                <>
                    <section aria-labelledby="progresso-cursos" className="space-y-3">
                        <h2 id="progresso-cursos" className="text-heading-small font-semibold text-default">
                            Progresso no curso
                        </h2>
                        <ul className="grid gap-3 md:grid-cols-2">
                            {courses.map((course) => (
                                <li key={course.id} className="space-y-2 rounded-xl border border-default bg-surface-raised p-4">
                                    <div className="flex items-center justify-between gap-2">
                                        <Link href={courseHref(course.slug)} className="min-w-0 truncate text-body font-medium text-default hover:underline">
                                            {course.titulo}
                                        </Link>
                                        <span className="text-body text-subtle">{coursePercent(course.aulas)}%</span>
                                    </div>
                                    <CourseProgressBar percent={coursePercent(course.aulas)} label={`Progresso em ${course.titulo}`} />
                                    <p className="text-body-small text-subtle">{progressLabel(completedCount(course.aulas), course.aulas.length)}</p>
                                </li>
                            ))}
                        </ul>
                    </section>
                    <Card title="Aulas concluídas">
                        <CompletedLessonsList items={completed.data} emptyAction={completedEmptyAction(courses)} />
                    </Card>
                </>
            )}
            <ResetProgressDialog open={resetting} onOpenChange={setResetting} />
        </div>
    )
}
