"use client"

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
import { urlFilterCodecs, useUrlFilters, type UrlFilterSchema } from "@/features/cadastros/hooks/useUrlFilters"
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
import { COURSES_PATH } from "./CourseRow"
import { StatusLozenge } from "./StatusLozenge"

const COURSE_TABS = ["dados", "aulas", "acesso"] as const
type CourseTabName = (typeof COURSE_TABS)[number]
interface CourseTabFilters {
    aba: CourseTabName
}
const DEFAULTS: CourseTabFilters = { aba: "dados" }
const SCHEMA: UrlFilterSchema<CourseTabFilters> = { aba: urlFilterCodecs.string(COURSE_TABS) }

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
    const [filters, setFilters] = useUrlFilters(DEFAULTS, SCHEMA)
    const { data: lessons } = useLessons(course.slug)
    const onSlugChanged = useCallback((slug: string) => router.replace(`${COURSES_PATH}/${slug}?aba=dados`), [router])
    const { form, save, submit, discard, isDirty, isSaving } = useCourseDataForm(course, onSlugChanged)
    const { guard, dialog } = useUnsavedChangesGuard({ dirty: isDirty, onDiscard: discard, onSave: submit })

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
                value={filters.aba}
                onValueChange={(aba) => {
                    guard(() => setFilters({ aba: aba as CourseTabName }))
                }}
                items={[
                    // CirclePlay: o registro de ícones do DS ainda não tem ícone de aula (migração da #191).
                    { value: "dados", label: "Dados", icon: "file-pen-line" },
                    { value: "aulas", label: "Aulas", icon: CirclePlay, count: lessons?.length ?? course.aulasTotal },
                    { value: "acesso", label: "Acesso", icon: "shield-check" },
                ]}
            >
                <AnimatePresence mode="wait">
                    <TabsPanel value={filters.aba} key={filters.aba} forceMount>
                        <motion.div {...tabMotionProps} className="pt-4">
                            {filters.aba === "dados" && <CourseDataTab course={course} form={form} onSave={() => void save()} onDiscard={discard} isSaving={isSaving} />}
                            {filters.aba === "aulas" && <CourseLessonsTab course={course} />}
                            {filters.aba === "acesso" && <CourseAccessTab course={course} />}
                        </motion.div>
                    </TabsPanel>
                </AnimatePresence>
            </Tabs>
            <UnsavedChangesDialog {...dialog} />
        </div>
    )
}
