"use client"

import { useMemo, type ReactNode } from "react"
import { BookOpen, GraduationCap, House, ListChecks } from "lucide-react"
import { iconRegistry, type IconName } from "@/components/zaturno/icons/registry"
import { AppShell } from "@/features/layout/components/AppShell"
import { PAGE_TITLES } from "@/features/layout/page-titles"
import type { NavSectionDef } from "@/features/layout/types"
import { useStudentCatalog } from "../../hooks/useStudentQueries"
import { useStudentRealtime } from "../../hooks/useStudentRealtime"
import { COURSES_LIST_PATH, courseHref, LEARNING_HOME_PATH, MY_LEARNING_PATH } from "./student-paths"

/** Caminho no topo das telas do Aprender: "Zaturno › Aprender › {página}". */
const TRAIL_ROOT = { label: "Aprender", href: LEARNING_HOME_PATH }

const FIXED_SECTION: NavSectionDef = {
    id: "aprender",
    items: [
        { href: LEARNING_HOME_PATH, label: "Início", title: PAGE_TITLES.learning, icon: House },
        { href: COURSES_LIST_PATH, label: "Cursos", title: PAGE_TITLES.learningCourses, icon: BookOpen },
        { href: MY_LEARNING_PATH, label: "Meu aprendizado", title: PAGE_TITLES.myLearning, icon: ListChecks },
    ],
}

/**
 * Moldura da área dos alunos (`/aprender`), fora de qualquer CRM de empresa: a mesma barra da Administração (com o
 * botão de ajuda marcado como ativo) e o menu Início, Cursos e Meu aprendizado, mais um atalho por curso liberado
 * para a pessoa, na ordem do painel. O tempo real refaz o menu quando um curso é publicado, arquivado ou muda de acesso.
 */
export function LearningShell({ children }: { children: ReactNode }) {
    useStudentRealtime()
    const { data } = useStudentCatalog()

    const sections = useMemo<NavSectionDef[]>(() => {
        const courses = data?.cursos ?? []
        if (courses.length === 0) return [FIXED_SECTION]
        return [
            FIXED_SECTION,
            {
                id: "aprender-cursos",
                label: "Cursos",
                items: courses.map((course) => ({
                    href: courseHref(course.slug),
                    label: course.titulo,
                    title: course.titulo,
                    icon: iconRegistry[course.icone as IconName]?.component ?? GraduationCap,
                })),
            },
        ]
    }, [data])

    return (
        <AppShell area="learning" sections={sections} basePath="" navLabel="Menu do Aprender" homeHref={LEARNING_HOME_PATH} trailRoot={TRAIL_ROOT}>
            {children}
        </AppShell>
    )
}
