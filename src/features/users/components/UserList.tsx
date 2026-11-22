"use client"

import { useMemo, useState } from "react"
import Link from "next/link"
import { AnimatePresence, motion } from "framer-motion"
import { Avatar } from "@/components/zaturno/avatar"
import { Button } from "@/components/zaturno/button"
import { Plus, Users } from "lucide-react"
import { CadastroHeader } from "@/features/cadastros/components/CadastroHeader"
import { useUrlFilters } from "@/features/cadastros/hooks/useUrlFilters"
import { CadastroTableCard } from "@/features/cadastros/components/CadastroTableCard"
import { CadastroTableSkeleton } from "@/features/cadastros/components/CadastroTableSkeleton"
import { StatusPill } from "@/features/cadastros/components/StatusPill"
import { TableAction } from "@/features/cadastros/components/TableAction"
import { EmptyState } from "@/components/feedback/EmptyState"
import { ErrorState } from "@/components/feedback/ErrorState"
import { listContainer, tableRow } from "@/components/motion/presets"
import { useCompanies } from "@/features/companies/hooks/useCompanies"
import { usePermissions } from "../hooks/usePermissions"
import { useAdminUsers, useDeleteUser } from "../hooks/useUsersAdmin"
import { UserDeleteDialog } from "./UserDeleteDialog"
import { RoleChip } from "@/features/roles/components/permissions/RoleChip"
import type { AdminUserDto } from "../services/user-admin-service"
import { UserFormDialog } from "./UserFormDialog"
import { UserFilters } from "./UserFilters"
import { DEFAULT_USER_FILTERS, USER_FILTER_SCHEMA, filterUsers, profileOptions } from "../utils/user-filters"
import { PAGE_TITLES } from "@/features/layout/page-titles"

const HIERARCHY_REASON = "Este usuário está acima do seu perfil."
const TH = "text-left p-3 font-medium text-xs uppercase tracking-wider text-muted-foreground"

export function UserList() {
    const { can, userId } = usePermissions()
    const { data: users = [], isLoading, isError, refetch } = useAdminUsers()
    const { data: companies = [] } = useCompanies()
    const [filters, setFilters, resetFilters] = useUrlFilters(DEFAULT_USER_FILTERS, USER_FILTER_SCHEMA)
    const [editing, setEditing] = useState<AdminUserDto | null>(null)
    const [open, setOpen] = useState(false)
    const [deleting, setDeleting] = useState<AdminUserDto | undefined>(undefined)
    const deleteUser = useDeleteUser()
    const companyName = useMemo(() => new Map(companies.map((company) => [company.id, company.nome])), [companies])

    const filtered = useMemo(() => filterUsers(users, filters), [users, filters])
    const profiles = useMemo(() => profileOptions(users), [users])
    const companyOptions = useMemo(() => companies.map((company) => ({ value: company.id, label: company.nome })), [companies])
    const hasFilters = filters.search.trim() !== "" || filters.perfis.length + filters.empresas.length + filters.status.length > 0

    const openDialog = (user: AdminUserDto | null) => {
        setEditing(user)
        setOpen(true)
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
                {isLoading ? (
                    <CadastroTableSkeleton columns={5} rows={6} />
                ) : isError ? (
                    <ErrorState onRetry={() => void refetch()} />
                ) : filtered.length === 0 ? (
                    <EmptyState icon={Users} title={hasFilters ? "Nenhum usuário encontrado" : "Nenhum usuário cadastrado"} />
                ) : (
                    <div className="overflow-x-auto">
                        <table className="w-full">
                            <thead>
                                <tr className="border-b">
                                    <th className={TH}>Usuário</th>
                                    <th className={TH}>Perfis</th>
                                    <th className={TH}>Empresas</th>
                                    <th className={`${TH} w-28`}>Status</th>
                                    {can("users.edit") && <th className={`${TH} w-36 text-right`}>Ações</th>}
                                </tr>
                            </thead>
                            <motion.tbody variants={listContainer} initial="hidden" animate="visible">
                                <AnimatePresence initial={false}>
                                    {filtered.map((user) => (
                                        <motion.tr key={user.id} variants={tableRow} exit="exit" className="border-b hover:bg-muted/50">
                                            <td className="max-w-0 p-3">
                                                <div className="flex items-center gap-3">
                                                    <Avatar name={user.nome} src={user.fotoUrl || undefined} size="md" isDecorative />
                                                    <div className="min-w-0">
                                                        <p className="truncate text-sm font-medium">{user.nome}</p>
                                                        <p className="truncate text-xs text-muted-foreground">{user.email}</p>
                                                    </div>
                                                </div>
                                            </td>
                                            <td className="p-3">
                                                <div className="flex flex-wrap gap-1">
                                                    {user.cargos.map((role) => (
                                                        <RoleChip key={role.id} cargo={role} />
                                                    ))}
                                                    {user.cargos.length === 0 && <span className="text-xs text-muted-foreground">Sem perfil</span>}
                                                </div>
                                            </td>
                                            <td className="p-3 text-xs text-muted-foreground">
                                                {user.acessoTodasEmpresas
                                                    ? "Todas (pelo perfil)"
                                                    : user.empresas.map((link) => companyName.get(link.companyId) ?? "—").join(", ") || "Nenhuma"}
                                                {user.cargosPorEmpresa.map((item) => (
                                                    <span key={item.companyId} className="block">
                                                        {companyName.get(item.companyId) ?? "—"}: {item.cargos.map((cargo) => cargo.nome).join(", ")}
                                                    </span>
                                                ))}
                                            </td>
                                            <td className="p-3">
                                                <StatusPill active={user.ativo} />
                                            </td>
                                            {can("users.edit") && (
                                                <td className="p-3 text-right">
                                                    <div className="flex items-center justify-end gap-1">
                                                        <TableAction
                                                            type="edit"
                                                            onClick={() => openDialog(user)}
                                                            disabled={!user.gerenciavel}
                                                            disabledReason={user.gerenciavel ? undefined : HIERARCHY_REASON}
                                                        />
                                                        <TableAction
                                                            type="delete"
                                                            onClick={() => setDeleting(user)}
                                                            disabled={user.id === userId || !user.gerenciavel}
                                                            disabledReason={user.id === userId ? "Você não pode excluir sua própria conta." : user.gerenciavel ? undefined : HIERARCHY_REASON}
                                                        />
                                                    </div>
                                                </td>
                                            )}
                                        </motion.tr>
                                    ))}
                                </AnimatePresence>
                            </motion.tbody>
                        </table>
                    </div>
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
