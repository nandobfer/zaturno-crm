"use client"

import { useMemo, useState } from "react"
import Link from "next/link"
import { Button } from "@/components/zaturno/button"
import { Plus, Users } from "lucide-react"
import { CadastroHeader } from "@/features/cadastros/components/CadastroHeader"
import { useUrlFilters } from "@/features/cadastros/hooks/useUrlFilters"
import { CadastroTableCard } from "@/features/cadastros/components/CadastroTableCard"
import { CadastroTableSkeleton } from "@/features/cadastros/components/CadastroTableSkeleton"
import { EmptyState } from "@/components/feedback/EmptyState"
import { ErrorState } from "@/components/feedback/ErrorState"
import { useMediaQuery } from "@/hooks/useMediaQuery"
import { useCompanies } from "@/features/companies/hooks/useCompanies"
import { usePermissions } from "../hooks/usePermissions"
import { useAdminUsers, useDeleteUser, useResendUserInvite } from "../hooks/useUsersAdmin"
import { UserDeleteDialog } from "./UserDeleteDialog"
import type { AdminUserDto } from "../services/user-admin-service"
import { UserFormDialog } from "./UserFormDialog"
import { UserFilters } from "./UserFilters"
import { UserCards } from "./list/UserCards"
import { UserTable } from "./list/UserTable"
import type { UserListViewProps } from "./list/user-row-parts"
import { DEFAULT_USER_FILTERS, USER_FILTER_SCHEMA, filterUsers, profileOptions } from "../utils/user-filters"
import { PAGE_TITLES } from "@/features/layout/page-titles"
import { WIDE_LIST_QUERY } from "@/components/crm/wide-list"

export function UserList() {
    const { can, userId } = usePermissions()
    const { data: users = [], isLoading, isError, refetch } = useAdminUsers()
    const { data: companies = [] } = useCompanies()
    const [filters, setFilters, resetFilters] = useUrlFilters(DEFAULT_USER_FILTERS, USER_FILTER_SCHEMA)
    const [editing, setEditing] = useState<AdminUserDto | null>(null)
    const [open, setOpen] = useState(false)
    const [deleting, setDeleting] = useState<AdminUserDto | undefined>(undefined)
    const deleteUser = useDeleteUser()
    const resend = useResendUserInvite()
    const companyName = useMemo(() => new Map(companies.map((company) => [company.id, company.nome])), [companies])

    const filtered = useMemo(() => filterUsers(users, filters), [users, filters])
    const profiles = useMemo(() => profileOptions(users), [users])
    const companyOptions = useMemo(() => companies.map((company) => ({ value: company.id, label: company.nome })), [companies])
    const hasFilters = filters.search.trim() !== "" || filters.perfis.length + filters.empresas.length + filters.status.length > 0

    const openDialog = (user: AdminUserDto | null) => {
        setEditing(user)
        setOpen(true)
    }
    // Tabela a partir de 768 px; abaixo, cards (ZC-57). `null` (hidratação): esqueleto, sem piscar o formato errado.
    const isWide = useMediaQuery(WIDE_LIST_QUERY)
    const viewProps: UserListViewProps = {
        users: filtered,
        companyName,
        canEdit: can("users.edit"),
        userId,
        onEdit: openDialog,
        onDelete: setDeleting,
        onResendInvite: (user) => resend.mutate(user.id),
        resendingId: resend.isPending ? (resend.variables ?? null) : null,
    }

    return (
        <div className="flex flex-col gap-6">
            <CadastroHeader
                title={PAGE_TITLES.users}
                description="Perfis são globais; cada usuário acessa as empresas (e filiais) a que está vinculado"
                actionLabel={can("users.edit") ? "Cadastrar usuário" : undefined}
                onAction={() => openDialog(null)}
                actionIcon={<Plus className="h-4 w-4" />}
            >
                {can("users.invite_batch") && (
                    <Button asChild>
                        <Link href="/administracao/usuarios/cadastrar-em-lote">Cadastrar várias pessoas</Link>
                    </Button>
                )}
            </CadastroHeader>
            <UserFilters
                values={filters}
                onChange={setFilters}
                onClear={resetFilters}
                total={filtered.length}
                profiles={profiles}
                companies={companyOptions}
            />
            <CadastroTableCard>
                {isLoading || isWide === null ? (
                    <CadastroTableSkeleton columns={5} rows={6} />
                ) : isError ? (
                    <ErrorState onRetry={() => void refetch()} />
                ) : filtered.length === 0 ? (
                    <EmptyState icon={Users} title={hasFilters ? "Nenhum usuário encontrado" : "Nenhum usuário cadastrado"} />
                ) : isWide ? (
                    <UserTable {...viewProps} />
                ) : (
                    <UserCards {...viewProps} />
                )}
            </CadastroTableCard>
            <UserFormDialog open={open} user={editing} isSelf={editing?.id === userId} onOpenChange={setOpen} />
            <UserDeleteDialog
                open={!!deleting}
                onOpenChange={(next) => !next && setDeleting(undefined)}
                user={deleting}
                isDeleting={deleteUser.isPending}
                onConfirm={async () => {
                    // Otimista: a linha sai na hora; em falha volta com toast (useDeleteUser).
                    if (deleting) deleteUser.mutate(deleting.id)
                }}
            />
        </div>
    )
}
