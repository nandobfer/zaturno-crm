"use client"

import { Alert } from "@/components/zaturno/alert"
import { Checkbox } from "@/components/zaturno/checkbox"
import { Skeleton } from "@/components/zaturno/skeleton"
import { StatusLozenge } from "@/features/learning/components/StatusLozenge"
import type { RoleCoursesDto } from "@/features/learning/types"

interface RoleLearningCoursesProps {
    /** Perfil ainda não salvo (`/perfis/novo`). */
    isNew: boolean
    isAdminRole: boolean
    courses: RoleCoursesDto["cursos"]
    selected: readonly string[]
    onToggle: (courseId: string, marcado: boolean) => void
    isLoading: boolean
    isError: boolean
    readOnly: boolean
}

/** Grupo "Aprender" da aba Permissões: uma opção por curso ("Ver o curso <título>"). Grava no Salvar do perfil. */
export function RoleLearningCourses({ isNew, isAdminRole, courses, selected, onToggle, isLoading, isError, readOnly }: RoleLearningCoursesProps) {
    return (
        <section aria-labelledby="role-learning" className="space-y-3 rounded-xl border border-default bg-surface-raised p-4">
            <div>
                <h3 id="role-learning" className="text-heading-small font-semibold text-default">
                    Aprender
                </h3>
                <p className="text-body text-subtle">Cursos que este perfil vê no Aprender. A mesma escolha aparece na aba Acesso de cada curso.</p>
            </div>
            {isNew ? (
                <p className="text-body text-subtle">Salve o perfil para escolher os cursos que ele vê.</p>
            ) : isAdminRole ? (
                <p className="text-body text-subtle">O Administrador vê todos os cursos.</p>
            ) : isLoading ? (
                <Skeleton shape="rect" height="6rem" />
            ) : isError ? (
                <Alert appearance="danger">Não foi possível carregar os cursos.</Alert>
            ) : courses.length === 0 ? (
                <p className="text-body text-subtle">Nenhum curso cadastrado.</p>
            ) : (
                <ul className="m-0 list-none space-y-2 p-0">
                    {courses.map((course) => (
                        <li key={course.id} className="flex flex-wrap items-center gap-x-2 gap-y-1">
                            <Checkbox label={`Ver o curso ${course.titulo}`} checked={selected.includes(course.id)} disabled={readOnly} onCheckedChange={(checked) => onToggle(course.id, checked === true)} />
                            {course.status !== "publicado" && <StatusLozenge status={course.status} />}
                            {selected.includes(course.id) && course.excecoes.length > 0 && <span className="text-body-small text-subtle">Exceto em: {course.excecoes.join(", ")}</span>}
                        </li>
                    ))}
                </ul>
            )}
        </section>
    )
}
