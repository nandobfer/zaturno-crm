"use client"

import { useNavigationGuardRegistry } from "@/features/layout/components/NavigationGuardProvider"
import { useCallback } from "react"
import { useRouter } from "next/navigation"
import axios from "axios"
import { AnimatePresence, motion } from "framer-motion"
import { CirclePlay } from "lucide-react"
import { Button } from "@/components/zaturno/button"
import { EmptyState } from "@/components/zaturno/empty-state"
import { Skeleton } from "@/components/zaturno/skeleton"
import { Tabs, TabsPanel } from "@/components/zaturno/tabs"
import { Tag } from "@/components/zaturno/tag"
import { ErrorState } from "@/components/feedback/ErrorState"
import { UnsavedChangesDialog } from "@/components/feedback/UnsavedChangesDialog"
import { tabMotionProps } from "@/features/cadastros/motion/tab-motion"
import { useGuardedTab, useTabRoute } from "@/features/layout/tabs/useTabRoute"
import { COURSE_SCREEN_TABS, type CourseTabName } from "../constants"
import { PageHeader } from "@/features/layout/components/PageHeader"
import { useDocumentTitle } from "@/features/layout/hooks/useDocumentTitle"
import { useUnsavedChangesGuard } from "@/features/layout/hooks/useUnsavedChangesGuard"
import { isRecentlyRenamed } from "../hooks/course-renames"
import { useCourseDataForm } from "../hooks/useCourseDataForm"
import { useLearningRealtime } from "../hooks/useLearningRealtime"
import { useCourse, useLessons } from "../hooks/useLearningQueries"
import type { CourseDetailDto } from "../types"
import { CourseAccessTab } from "./CourseAccessTab"
import { CourseActions } from "./CourseActions"
import { CourseDataTab } from "./CourseDataTab"
import { CourseLessonsTab } from "./CourseLessonsTab"
import { COURSES_PATH, coursePath } from "./CourseRow"
import { StatusLozenge } from "./StatusLozenge"

const COURSE_TAB_IDS: readonly CourseTabName[] = COURSE_SCREEN_TABS.map((tab) => tab.id)

/** Tela do curso: cabeçalho (status e ações) e as abas Dados, Aulas e Acesso (guardadas no endereço). */
export function CoursePage({ slug }: { slug: string }) {
    useLearningRealtime()
    const { data: course, isLoading, error, refetch } = useCourse(slug)
    useDocumentTitle(course?.titulo)

    if (isLoading) return <Skeleton shape="rect" height="24rem" />
    // 404 vale mesmo com dado em cache (curso excluído por outra pessoa), exceto quando esta tela acabou de trocar o endereço.
    if (axios.isAxiosError(error) && error.response?.status === 404 && !isRecentlyRenamed(slug)) {
        return (
            <EmptyState
                icon="file-search"
                title="Curso não encontrado"
                description="O endereço está errado ou o curso foi excluído."
                action={
                    <Button asChild appearance="primary">
                        <a href={COURSES_PATH}>Voltar para os cursos</a>
                    </Button>
                }
            />
        )
    }
    // Com dado em cache, uma falha ao refazer a consulta não troca a tela por um erro.
    if (!course) return <ErrorState title="Não foi possível carregar o curso" onRetry={() => void refetch()} />
    return <CourseView course={course} />
}

function CourseView({ course }: { course: CourseDetailDto }) {
    const router = useRouter()
    const route = useTabRoute<CourseTabName>(`${COURSES_PATH}/${course.slug}`, COURSE_TAB_IDS, { legacyParam: "aba" })
    const aba: CourseTabName = route.active ?? "dados"
    const { data: lessons } = useLessons(course.slug)
    const { settle } = useNavigationGuardRegistry()
    const onSlugChanged = useCallback((slug: string) => settle(() => router.replace(coursePath(slug))), [router, settle])
    const { form, save, submit, discard, isDirty, isSaving } = useCourseDataForm(course, onSlugChanged)
    const { dialog } = useUnsavedChangesGuard({ dirty: isDirty, onDiscard: discard, onSave: submit })
    const { select } = useGuardedTab(route, isDirty, discard)

    return (
        <div className="space-y-6">
            <PageHeader
                title={course.titulo}
                trail={{ label: "Cursos", href: COURSES_PATH }}
                titleAdornment={
                    <span className="inline-flex flex-wrap items-center gap-2">
                        <StatusLozenge status={course.status} />
                        {course.boasVindas && <Tag color="purple">Boas-vindas</Tag>}
                    </span>
                }
                actions={<CourseActions course={course} />}
            />
            <Tabs
                label="Seções do curso"
                value={aba}
                onValueChange={(next) => select(next as CourseTabName)}
                items={[
                    // CirclePlay: o registro de ícones do DS ainda não tem ícone de aula (migração da #191).
                    { value: "dados", label: "Dados", icon: "file-pen-line" },
                    { value: "aulas", label: "Aulas", icon: CirclePlay, count: lessons?.length ?? course.aulasTotal },
                    { value: "acesso", label: "Acesso", icon: "shield-check" },
                ]}
            >
                <AnimatePresence mode="wait">
                    <TabsPanel value={aba} key={aba} forceMount>
                        <motion.div {...tabMotionProps} className="pt-4">
                            {aba === "dados" && <CourseDataTab course={course} form={form} onSave={() => void save()} onDiscard={discard} isSaving={isSaving} />}
                            {aba === "aulas" && <CourseLessonsTab course={course} />}
                            {aba === "acesso" && <CourseAccessTab course={course} />}
                        </motion.div>
                    </TabsPanel>
                </AnimatePresence>
            </Tabs>
            <UnsavedChangesDialog {...dialog} />
        </div>
    )
}
