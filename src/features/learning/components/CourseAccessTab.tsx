"use client"

import { toast } from "sonner"
import { Alert } from "@/components/zaturno/alert"
import { EmptyState } from "@/components/zaturno/empty-state"
import { Skeleton } from "@/components/zaturno/skeleton"
import { AnimatedNumber } from "@/components/motion/AnimatedNumber"
import { ErrorState } from "@/components/feedback/ErrorState"
import type { CourseAccessChange } from "../schemas/learning.schema"
import { useCourseMutations } from "../hooks/useLearningMutations"
import { useAccessOptions } from "../hooks/useLearningQueries"
import type { CourseDetailDto } from "../types"
import { combinationCounts, matrixRoles } from "../utils/access-matrix"
import { AccessLegend } from "./AccessLegend"
import { CourseAccessMatrix } from "./CourseAccessMatrix"

/**
 * Aba Acesso: grade empresa × perfil. A pessoa vê o curso quando uma empresa dela E um perfil dela estão liberados.
 * Cada clique grava na hora (otimista, com reversão) e avisa quem passa a ver o curso.
 */
export function CourseAccessTab({ course }: { course: CourseDetailDto }) {
    const { data: options, isLoading, isError, refetch } = useAccessOptions()
    const { access } = useCourseMutations(course.slug)

    if (isLoading) return <Skeleton shape="rect" height="16rem" />
    if (isError || !options) return <ErrorState title="Não foi possível carregar empresas e perfis" onRetry={() => void refetch()} />

    function change(change: CourseAccessChange, name: string, message?: string) {
        access.mutate(change, { onSuccess: () => toast.success(message ?? `${name} ${change.marcado ? "passa a ver" : "deixa de ver"} o curso.`) })
    }

    function changeCell(company: { id: string; nome: string }, role: { id: string; nome: string }, marcado: boolean) {
        change({ tipo: "combinacao", empresaId: company.id, perfilId: role.id, marcado }, role.nome, `${role.nome} ${marcado ? "passa a ver" : "deixa de ver"} o curso em ${company.nome}.`)
    }

    const columns = matrixRoles(options.roles)
    if (options.companies.length === 0 || columns.length === 0) {
        return <EmptyState icon="shield-check" title="Ainda não há o que liberar" description={options.companies.length === 0 ? "Cadastre uma empresa para escolher quem vê o curso." : "Cadastre um perfil (além do Administrador) para escolher quem vê o curso."} />
    }

    const noCompany = !course.empresas.todas && course.empresas.ids.length === 0
    const noRole = !columns.some((role) => course.perfis.includes(role.id))
    const { granted, blocked, total } = combinationCounts(options.companies, options.roles, course.empresas, course.perfis, course.excecoes)
    const noCombination = !noCompany && !noRole && granted === 0

    return (
        <div className="space-y-4">
            <div className="flex flex-wrap items-start justify-between gap-4">
                <div className="min-w-0 space-y-1">
                    <h2 className="text-heading-small text-default">Quem pode ver este curso</h2>
                    <p className="text-body text-subtle">Clique no nome de um perfil ou de uma empresa para liberar. Cada quadrado preenchido é um grupo de pessoas que verá o curso. Clique num quadrado para tirar ou devolver o acesso só naquela empresa.</p>
                </div>
                <div className="shrink-0 rounded-lg bg-neutral px-3 py-2 text-body-small text-subtle" aria-live="polite">
                    <p>
                        <AnimatedNumber value={granted} className="text-heading-small font-semibold text-brand" /> de <span className="tabular-nums">{total}</span> combinações
                    </p>
                    {blocked > 0 && <p data-testid="access-exceptions">{blocked === 1 ? "1 exceção" : `${blocked} exceções`}</p>}
                </div>
            </div>
            {noCompany && <Alert appearance="warning">Nenhuma empresa tem acesso a este curso. Só administradores vão vê-lo.</Alert>}
            {noRole && <Alert appearance="warning">Nenhum perfil tem acesso a este curso. Só administradores vão vê-lo.</Alert>}
            {noCombination && <Alert appearance="warning">Nenhuma combinação liberada. Só administradores vão ver este curso.</Alert>}
            <CourseAccessMatrix
                companies={options.companies}
                roles={options.roles}
                access={course.empresas}
                selected={course.perfis}
                excecoes={course.excecoes}
                onToggleAllCompanies={(marcado) => change({ tipo: "todas", marcado }, "Todas as empresas")}
                onToggleCompany={(company, marcado) => change({ tipo: "empresa", id: company.id, marcado }, company.nome)}
                onToggleRole={(role, marcado) => change({ tipo: "perfil", id: role.id, marcado }, role.nome)}
                onToggleCell={changeCell}
                onToggleAllRoles={(marcado) => change({ tipo: "perfis", marcado }, "Todos os perfis", marcado ? "Todos os perfis ativos passam a ver o curso." : "Nenhum perfil, além do Administrador, vê o curso.")}
            />
            <AccessLegend />
        </div>
    )
}
