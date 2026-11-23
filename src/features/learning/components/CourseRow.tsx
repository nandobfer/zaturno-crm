"use client"

import Link from "next/link"
import { Icon } from "@/components/zaturno/icons/icon"
import type { IconName } from "@/components/zaturno/icons/registry"
import { Tag } from "@/components/zaturno/tag"
import type { DragHandleProps } from "@/components/crm/sortable-list"
import { LEARNING_ICONS, type CourseTabName } from "../constants"
import type { AccessOptionsDto, CourseListItemDto } from "../types"
import { companiesSummary, rolesSummary } from "../utils/access-summary"
import { formatTotalDuration, lessonsCountLabel } from "../utils/lessons-count-label"
import { CourseCover } from "./CourseCover"
import { StatusLozenge } from "./StatusLozenge"

interface CourseRowProps {
    course: CourseListItemDto
    options: AccessOptionsDto | undefined
    drag: DragHandleProps
}

export const COURSES_PATH = "/administracao/cursos"

/**
 * Endereço do curso, sempre com a aba (ZC-27). A aba no caminho também mantém alcançável um curso antigo cujo endereço
 * colide com as abas da lista (`cursos`, `categorias`): `/administracao/cursos/categorias` é a aba da lista, mas
 * `/administracao/cursos/categorias/dados` só casa com a tela do curso.
 */
export const coursePath = (slug: string, aba: CourseTabName = "dados") => `${COURSES_PATH}/${slug}/${aba}`

const KNOWN_ICONS = new Set<string>(LEARNING_ICONS.map((icon) => icon.name))

export function categoryText(course: Pick<CourseListItemDto, "categoriaNome" | "categoriaAtiva">) {
    return course.categoriaAtiva ? course.categoriaNome : `${course.categoriaNome} (desativada)`
}

/** Linha do curso na lista: alça, capa, título, categoria · aulas · tempo, acesso (abaixo) e status. Clicar abre o curso. */
export function CourseRow({ course, options, drag }: CourseRowProps) {
    const adminId = options?.roles.find((role) => role.isAdmin)?.id
    const roles = options?.roles.map((role) => ({ id: role.id, nome: role.nome, ativo: role.ativo })) ?? []
    const duration = course.aulasPublicadas > 0 && course.duracaoSegundos > 0 ? ` · ${formatTotalDuration(course.duracaoSegundos)}` : ""

    return (
        <div className="flex items-center gap-3 rounded-xl border border-default bg-surface-raised p-3 transition-shadow hover:shadow-sm">
            {drag.handle}
            <Link href={coursePath(course.slug)} className="flex min-w-0 flex-1 flex-wrap items-center gap-x-4 gap-y-2 rounded-md focus-visible:outline-2 focus-visible:outline-offset-2">
                <CourseCover url={course.capaUrl} />
                <div className="min-w-[10rem] flex-1">
                    <div className="flex flex-wrap items-center gap-2">
                        <span className="text-brand" aria-hidden="true">
                            {KNOWN_ICONS.has(course.icone) && <Icon name={course.icone as IconName} size="md" />}
                        </span>
                        <span className="text-heading-xsmall font-semibold text-default">{course.titulo}</span>
                        {course.boasVindas && <Tag color="purple">Boas-vindas</Tag>}
                    </div>
                    <p className="mt-1 text-body text-subtle">
                        {categoryText(course)} · {lessonsCountLabel(course.aulasPublicadas, course.aulasTotal)}
                        {duration}
                    </p>
                    <p className="mt-1 flex flex-wrap items-center gap-x-4 gap-y-1 text-body text-subtle">
                        <span className="inline-flex items-center gap-1.5">
                            <Icon name="building-2" size="sm" />
                            {companiesSummary(course.empresas)}
                        </span>
                        <span className="inline-flex items-center gap-1.5">
                            <Icon name="users" size="sm" />
                            {rolesSummary(course.perfis, roles, adminId)}
                        </span>
                        {course.excecoes.length > 0 && (
                            <span className="inline-flex items-center gap-1.5">
                                <Icon name="ban" size="sm" />
                                {course.excecoes.length === 1 ? "1 exceção" : `${course.excecoes.length} exceções`}
                            </span>
                        )}
                    </p>
                </div>
                <StatusLozenge status={course.status} />
            </Link>
        </div>
    )
}
