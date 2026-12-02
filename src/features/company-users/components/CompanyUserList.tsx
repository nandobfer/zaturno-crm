"use client"

import { useMemo, useState } from "react"
import { AnimatePresence, motion } from "framer-motion"
import { Plus, Users } from "lucide-react"
import { CadastroHeader } from "@/features/cadastros/components/CadastroHeader"
import { CadastroTableCard } from "@/features/cadastros/components/CadastroTableCard"
import { CadastroTableSkeleton } from "@/features/cadastros/components/CadastroTableSkeleton"
import { ListFilters } from "@/features/cadastros/components/ListFilters"
import { useUrlFilters } from "@/features/cadastros/hooks/useUrlFilters"
import { EmptyState } from "@/components/feedback/EmptyState"
import { ErrorState } from "@/components/feedback/ErrorState"
import { listContainer } from "@/components/motion/presets"
import { useCompanySlug } from "@/features/companies/hooks/useCompanySlug"
import { useCurrentUser } from "@/features/users/hooks/useCurrentUser"
import { usePermissions } from "@/features/users/hooks/usePermissions"
import { PAGE_TITLES } from "@/features/layout/page-titles"
import { useCompanyUsers, useCompanyUsersRealtime, useResendCompanyUserInvite, useUnlinkCompanyUser } from "../hooks/useCompanyUsers"
import type { CompanyUserDto } from "../types"
import { COMPANY_USER_FILTER_SCHEMA, DEFAULT_COMPANY_USER_FILTERS, filterCompanyUsers, rowBlockReason } from "../utils/company-user-filters"
import { CompanyUserInviteDialog } from "./CompanyUserInviteDialog"
import { CompanyUserLinkDialog } from "./CompanyUserLinkDialog"
import { CompanyUserRow } from "./CompanyUserRow"
import { CompanyUserUnlinkDialog } from "./CompanyUserUnlinkDialog"

const TH = "text-left p-3 font-medium text-xs uppercase tracking-wider text-muted-foreground"

/**
 * Cadastros › Usuários (ZC-17): só quem tem vínculo com ESTA empresa. "Adicionar usuário" convida por e-mail; editar
 * muda os perfis e filiais nesta empresa; remover tira só o vínculo (a conta e as outras empresas continuam).
 */
export function CompanyUserList() {
    const slug = useCompanySlug()
    const { can, userId } = usePermissions()
    const { data: me } = useCurrentUser()
    const companyName = me?.empresas.find((company) => company.slug === slug)?.nome ?? "esta empresa"
    const { data: users = [], isLoading, isError, refetch } = useCompanyUsers()
    useCompanyUsersRealtime()
    const [filters, setFilters, resetFilters] = useUrlFilters(DEFAULT_COMPANY_USER_FILTERS, COMPANY_USER_FILTER_SCHEMA)
    const [inviting, setInviting] = useState(false)
    const [editing, setEditing] = useState<CompanyUserDto | null>(null)
    const [unlinking, setUnlinking] = useState<CompanyUserDto | null>(null)
    const unlink = useUnlinkCompanyUser()
    const resend = useResendCompanyUserInvite()
    const canEdit = can("company.users.edit")
    const filtered = useMemo(() => filterCompanyUsers(users, filters), [users, filters])
    const hasFilters = filters.search.trim() !== ""

    return (
        <div className="flex flex-col gap-6">
            <CadastroHeader
                title={PAGE_TITLES.companyUsers}
                description="Pessoas que acessam esta empresa e os perfis delas aqui"
                actionLabel={canEdit ? "Adicionar usuário" : undefined}
                onAction={() => setInviting(true)}
                actionIcon={<Plus className="h-4 w-4" />}
            />
            <ListFilters
                total={filtered.length}
                onClear={resetFilters}
                search={{ value: filters.search, onChange: (search) => setFilters({ ...filters, search }), placeholder: "Nome ou e-mail..." }}
            />
            <CadastroTableCard>
                {isLoading ? (
                    <CadastroTableSkeleton columns={5} rows={6} />
                ) : isError ? (
                    <ErrorState onRetry={() => void refetch()} />
                ) : filtered.length === 0 ? (
                    <EmptyState
                        icon={Users}
                        title={hasFilters ? "Nenhum usuário encontrado" : "Nenhum usuário vinculado a esta empresa"}
                        actionLabel={!hasFilters && canEdit ? "Adicionar usuário" : undefined}
                        onAction={() => setInviting(true)}
                    />
                ) : (
                    <div className="overflow-x-auto">
                        <table className="w-full">
                            <thead>
                                <tr className="border-b">
                                    <th className={TH}>Usuário</th>
                                    <th className={TH}>Perfis nesta empresa</th>
                                    <th className={TH}>Filiais</th>
                                    <th className={`${TH} w-40`}>Status</th>
                                    {canEdit && <th className={`${TH} w-36 text-right`}>Ações</th>}
                                </tr>
                            </thead>
                            <motion.tbody variants={listContainer} initial="hidden" animate="visible">
                                <AnimatePresence initial={false}>
                                    {filtered.map((user) => (
                                        <CompanyUserRow
                                            key={user.id}
                                            user={user}
                                            canEdit={canEdit}
                                            blockReason={rowBlockReason(user, userId)}
                                            onEdit={() => setEditing(user)}
                                            onUnlink={() => setUnlinking(user)}
                                            onResendInvite={() => resend.mutate(user.id)}
                                            resending={resend.isPending && resend.variables === user.id}
                                        />
                                    ))}
                                </AnimatePresence>
                            </motion.tbody>
                        </table>
                    </div>
                )}
            </CadastroTableCard>
            <CompanyUserInviteDialog
                open={inviting}
                onOpenChange={setInviting}
                onEditLinked={(id) => {
                    setInviting(false)
                    setEditing(users.find((user) => user.id === id) ?? null)
                }}
            />
            <CompanyUserLinkDialog user={editing} onOpenChange={(open) => !open && setEditing(null)} />
            <CompanyUserUnlinkDialog
                user={unlinking}
                companyName={companyName}
                onOpenChange={(open) => !open && setUnlinking(null)}
                onConfirm={() => {
                    // Otimista: a linha sai na hora; em falha volta com toast (useUnlinkCompanyUser).
                    if (unlinking) unlink.mutate(unlinking.id)
                    setUnlinking(null)
                }}
            />
        </div>
    )
}
