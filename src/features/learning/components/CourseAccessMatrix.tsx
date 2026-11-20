"use client"

import { Button } from "@/components/zaturno/button"
import { Checkbox } from "@/components/zaturno/checkbox"
import type { AccessOptionsDto, CourseAccessDto, CourseAccessExceptionDto } from "../types"
import { allRolesState, matrixRoles, roleMarked } from "../utils/access-matrix"
import { AccessCompanyRow } from "./AccessCompanyRow"
import { AccessRoleHeader } from "./AccessRoleHeader"

type Company = AccessOptionsDto["companies"][number]
type Role = AccessOptionsDto["roles"][number]

interface CourseAccessMatrixProps {
    companies: Company[]
    roles: Role[]
    access: CourseAccessDto
    selected: string[]
    excecoes: CourseAccessExceptionDto[]
    onToggleAllCompanies: (marcado: boolean) => void
    onToggleCompany: (company: Company, marcado: boolean) => void
    onToggleRole: (role: Role, marcado: boolean) => void
    /** Um quadrado: `marcado: false` bloqueia o perfil só nesta empresa (exceção); `true` devolve o acesso. */
    onToggleCell: (company: Company, role: Role, marcado: boolean) => void
    /** Marca todos os perfis ativos (ou desmarca todos), de uma vez. */
    onToggleAllRoles: (marcado: boolean) => void
}

/**
 * Grade empresa × perfil. Clicar no nome da empresa ou do perfil libera (a pessoa vê o curso quando uma empresa dela E um
 * perfil dela estão liberados); clicar num quadrado bloqueia ou devolve o perfil só naquela empresa (exceção).
 * O Administrador não vira coluna (sempre vê tudo); fica na legenda.
 */
export function CourseAccessMatrix({ companies, roles, access, selected, excecoes, onToggleAllCompanies, onToggleCompany, onToggleRole, onToggleCell, onToggleAllRoles }: CourseAccessMatrixProps) {
    const columns = matrixRoles(roles)
    const rolesState = allRolesState(roles, selected)
    const hasEligible = columns.some((role) => role.ativo)

    return (
        <div className="overflow-x-auto rounded-lg border border-default bg-surface-raised">
            <table className="w-full min-w-max border-collapse">
                <caption className="sr-only">Empresas e perfis com acesso ao curso</caption>
                <thead>
                    <tr>
                        <th scope="col" className="sticky left-0 z-10 w-64 min-w-56 bg-surface-raised px-3 py-3 text-left align-top font-normal">
                            <span className="block text-heading-xxsmall uppercase text-subtlest">Empresa ↓ · Perfil →</span>
                            <Button appearance="link" size="sm" className="mt-1 h-auto px-0" disabled={!hasEligible} onClick={() => onToggleAllRoles(rolesState !== "all")}>
                                {rolesState === "all" ? "Desmarcar todos os perfis" : "Marcar todos os perfis"}
                            </Button>
                        </th>
                        {columns.map((role) => (
                            <th key={role.id} scope="col" className="px-1.5 py-2 align-middle font-normal">
                                <AccessRoleHeader role={role} marked={roleMarked(selected, role.id)} onToggle={(item, marcado) => onToggleRole(item, marcado)} />
                            </th>
                        ))}
                    </tr>
                </thead>
                <tbody>
                    <tr>
                        <th scope="row" className="sticky left-0 z-10 border-t border-default bg-surface-raised px-3 py-2.5 text-left align-middle font-normal">
                            <Checkbox label="Todas as empresas" helperText="inclui as cadastradas depois" checked={access.todas} onCheckedChange={(checked) => onToggleAllCompanies(checked === true)} />
                        </th>
                        <td colSpan={Math.max(columns.length, 1)} className="border-t border-default px-3 py-2.5 align-middle text-body-small text-subtle">
                            {access.todas ? "Marcado: todas as empresas, inclusive as cadastradas depois." : "Desmarcado: só as empresas marcadas abaixo."}
                        </td>
                    </tr>
                    {companies.map((company) => (
                        <AccessCompanyRow key={company.id} company={company} roles={columns} allRoles={roles} access={access} selected={selected} excecoes={excecoes} onToggle={onToggleCompany} onToggleCell={onToggleCell} />
                    ))}
                </tbody>
            </table>
        </div>
    )
}
