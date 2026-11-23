"use client"

import { useCallback, useMemo, useState } from "react"
import { Plus, ShieldCheck } from "lucide-react"
import { useRouter } from "next/navigation"
import { toast } from "sonner"
import { CadastroHeader } from "@/features/cadastros/components/CadastroHeader"
import { CadastroTableCard } from "@/features/cadastros/components/CadastroTableCard"
import { CadastroTableSkeleton } from "@/features/cadastros/components/CadastroTableSkeleton"
import { useUrlFilters } from "@/features/cadastros/hooks/useUrlFilters"
import { EmptyState } from "@/components/feedback/EmptyState"
import { ErrorState } from "@/components/feedback/ErrorState"
import { useCompanySlug } from "@/features/companies/hooks/useCompanySlug"
import { usePermissions } from "@/features/users/hooks/usePermissions"
import { PAGE_TITLES } from "@/features/layout/page-titles"
import { guideTarget } from "@/features/guides/catalog/targets"
import { RoleFilters } from "@/features/roles/components/RoleFilters"
import { RoleSortableTable } from "@/features/roles/components/RoleSortableTable"
import { DEFAULT_ROLE_FILTERS, filterRolesByScope, ROLE_FILTER_SCHEMA } from "@/features/roles/utils/role-filters"
import type { IRole } from "@/features/roles/types"
import { apiErrorMessage } from "@/lib/api"
import { companyRolesPath } from "../constants"
import { useCompanyRoles } from "../hooks/useCompanyRoles"
import { useCompanyRolesRealtime } from "../hooks/useCompanyRolesRealtime"
import type { CompanyRoleDto } from "../types"
import { CompanyRoleDeleteDialog } from "./CompanyRoleDeleteDialog"
import { CompanyRoleOriginBadge } from "./CompanyRoleOriginBadge"

/**
 * Cadastros › Perfis (ZC-26): os perfis DESTA empresa, na ordem dela — que É a hierarquia dela. O perfil do dono fica
 * no topo, só em leitura. Quem tem `company.roles.edit` cria e arrasta/edita/exclui só os perfis abaixo do seu
 * (o servidor decide e devolve `somenteLeitura` por linha).
 */
export function CompanyRoleList() {
    const slug = useCompanySlug()
    const router = useRouter()
    const { can } = usePermissions()
    const canEdit = can("company.roles.edit")
    const [filtros, setFiltros, resetFiltros] = useUrlFilters(DEFAULT_ROLE_FILTERS, ROLE_FILTER_SCHEMA)
    const [roleToDelete, setRoleToDelete] = useState<CompanyRoleDto | null>(null)
    /** Ordem otimista enquanto o servidor não confirma, com a lista que a originou. */
    const [ordemLocal, setOrdemLocal] = useState<{ chave: string; ids: string[] } | null>(null)
    useCompanyRolesRealtime()

    const { roles: rolesDaApi = [], isLoading, error, refetch, reorderRoles } = useCompanyRoles({
        search: filtros.search || undefined,
        ativo: filtros.status.length === 1 ? filtros.status[0] === "ativo" : undefined,
    })
    const roles = useMemo(() => filterRolesByScope(rolesDaApi, filtros.escopos), [rolesDaApi, filtros.escopos])
    const hasFilters = filtros.search.trim() !== "" || filtros.status.length > 0 || filtros.escopos.length > 0
    const idsDoServidor = roles.map((role) => role._id).join(",")

    const rolesOrdenados = useMemo(() => {
        if (!ordemLocal || ordemLocal.chave !== idsDoServidor) return roles
        const porId = new Map(roles.map((role) => [role._id, role]))
        return ordemLocal.ids.map((id) => porId.get(id)).filter((role): role is CompanyRoleDto => role !== undefined)
    }, [roles, ordemLocal, idsDoServidor])

    const byId = useMemo(() => new Map(roles.map((role) => [role._id, role])), [roles])
    const asCompanyRole = useCallback((role: IRole) => byId.get(role._id), [byId])
    const podeReordenar = useCallback((role: IRole) => canEdit && asCompanyRole(role)?.somenteLeitura === false, [asCompanyRole, canEdit])

    const handleReorder = (proxima: string[]) => {
        setOrdemLocal({ chave: idsDoServidor, ids: proxima })
        // O perfil do dono nunca entra na ordem da empresa.
        const ordem = proxima.filter((id) => byId.get(id)?.origem !== "dono")
        reorderRoles.mutate(ordem, {
            onError: (err) => {
                setOrdemLocal(null)
                toast.error(apiErrorMessage(err, "Erro ao reordenar perfis"))
            },
        })
    }

    return (
        <div className="flex flex-col gap-6">
            <div {...guideTarget("perfis.novo")}>
                <CadastroHeader
                    title={PAGE_TITLES.companyRoles}
                    description="Perfis que valem só nesta empresa. A ordem da lista é a hierarquia: arraste para reordenar os perfis abaixo do seu."
                    actionLabel={canEdit ? "Novo perfil" : undefined}
                    onAction={canEdit ? () => router.push(`${companyRolesPath(slug)}/novo`) : undefined}
                    actionIcon={<Plus size={18} />}
                />
            </div>

            <RoleFilters values={filtros} onChange={setFiltros} onClear={resetFiltros} total={roles.length} />

            <div {...guideTarget("perfis.lista")}>
                <CadastroTableCard>
                    {isLoading ? (
                        <CadastroTableSkeleton columns={5} />
                    ) : error ? (
                        <ErrorState title="Não foi possível carregar os perfis" description={apiErrorMessage(error, "Tente novamente.")} onRetry={() => void refetch()} />
                    ) : roles.length === 0 ? (
                        <EmptyState
                            icon={ShieldCheck}
                            title={hasFilters ? "Nenhum perfil encontrado" : "Esta empresa ainda não tem perfis"}
                            description={hasFilters ? "Tente ajustar os filtros para encontrar o que procura." : undefined}
                            actionLabel={!hasFilters && canEdit ? "Novo perfil" : undefined}
                            onAction={() => router.push(`${companyRolesPath(slug)}/novo`)}
                        />
                    ) : (
                        <>
                            <RoleSortableTable
                                roles={rolesOrdenados}
                                mostrarOrdem={canEdit}
                                podeReordenar={podeReordenar}
                                onReorder={handleReorder}
                                onEdit={(role) => router.push(`${companyRolesPath(slug)}/${role._id}`)}
                                onDelete={(role) => setRoleToDelete(asCompanyRole(role) ?? null)}
                                renderBadge={(role) => {
                                    const origem = asCompanyRole(role)?.origem
                                    return origem ? <CompanyRoleOriginBadge origem={origem} /> : null
                                }}
                                isReadOnly={(role) => asCompanyRole(role)?.somenteLeitura !== false}
                            />
                            <div className="mt-4 border-t pt-4">
                                <p className="text-sm text-muted-foreground">
                                    Total: {roles.length} {roles.length === 1 ? "perfil" : "perfis"}
                                </p>
                            </div>
                        </>
                    )}
                </CadastroTableCard>
            </div>

            <CompanyRoleDeleteDialog role={roleToDelete} onOpenChange={(open) => !open && setRoleToDelete(null)} />
        </div>
    )
}
