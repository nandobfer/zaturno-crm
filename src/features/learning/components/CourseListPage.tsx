"use client"

import { useState } from "react"
import { AnimatePresence, motion } from "framer-motion"
import { GraduationCap } from "lucide-react"
import { Button } from "@/components/zaturno/button"
import { Skeleton } from "@/components/zaturno/skeleton"
import { Tabs, TabsPanel } from "@/components/zaturno/tabs"
import { PageHeader } from "@/features/layout/components/PageHeader"
import { PAGE_TITLES } from "@/features/layout/page-titles"
import { tabMotionProps } from "@/features/cadastros/motion/tab-motion"
import { useTabRoute } from "@/features/layout/tabs/useTabRoute"
import { COURSE_TABS, type CourseTab } from "../utils/course-filters"
import { useCourseFilters } from "../hooks/useCourseFilters"
import { useLearningRealtime } from "../hooks/useLearningRealtime"
import { useCategories, useCourses } from "../hooks/useLearningQueries"
import { CategoriesTab } from "./CategoriesTab"
import { CoursesTab } from "./CoursesTab"
import { NewCourseDialog } from "./NewCourseDialog"

/**
 * Administração › Cursos: lista de cursos e categorias do Aprender, cada aba no caminho
 * (`/administracao/cursos/cursos|categorias`, ZC-27); busca e situação ficam na query string.
 */
export function CourseListPage() {
    useLearningRealtime()
    const [filters, setFilters] = useCourseFilters()
    const { active: aba, go } = useTabRoute<CourseTab>("/administracao/cursos", COURSE_TABS, { legacyParam: "aba" })
    const { data: courses } = useCourses()
    const { data: categories } = useCategories()
    const [creating, setCreating] = useState(false)

    return (
        <div className="space-y-6">
            <PageHeader
                title={PAGE_TITLES.learningCourses}
                description="Cursos e aulas do Aprender: envie os vídeos, organize a ordem e escolha quais empresas e perfis veem cada curso."
                actions={
                    <Button appearance="primary" iconBefore="plus" onClick={() => setCreating(true)}>
                        Novo curso
                    </Button>
                }
            />
            <Tabs
                label="Cursos e categorias"
                value={aba ?? "cursos"}
                onValueChange={(next) => go(next as CourseTab)}
                items={[
                    // GraduationCap: o registro de ícones do DS ainda não tem ícone de curso (migração da #191).
                    { value: "cursos", label: "Cursos", icon: GraduationCap, count: courses?.length },
                    { value: "categorias", label: "Categorias", icon: "tag", count: categories?.length },
                ]}
            >
                <AnimatePresence mode="wait">
                    <TabsPanel value={aba ?? "cursos"} key={aba} forceMount>
                        <motion.div {...tabMotionProps} className="pt-4">
                            {/* Sem aba no caminho, o redirecionamento está a caminho: nenhuma aba monta (nem consulta) antes dele. */}
                            {aba === null ? (
                                <Skeleton shape="rect" height="16rem" />
                            ) : aba === "cursos" ? (
                                <CoursesTab filters={filters} onFiltersChange={(patch) => setFilters((current) => ({ ...current, ...patch }))} onNewCourse={() => setCreating(true)} />
                            ) : (
                                <CategoriesTab />
                            )}
                        </motion.div>
                    </TabsPanel>
                </AnimatePresence>
            </Tabs>
            <NewCourseDialog open={creating} onOpenChange={setCreating} categories={categories ?? []} existingSlugs={(courses ?? []).map((course) => course.slug)} />
        </div>
    )
}
