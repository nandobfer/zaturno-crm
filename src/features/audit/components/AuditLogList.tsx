"use client"

import { useMemo, useState } from "react"
import { ScrollText } from "lucide-react"
import { Button } from "@/components/zaturno/button"
import { EmptyState } from "@/components/feedback/EmptyState"
import { ErrorState } from "@/components/feedback/ErrorState"
import { CadastroHeader } from "@/features/cadastros/components/CadastroHeader"
import { CadastroTableCard } from "@/features/cadastros/components/CadastroTableCard"
import { CadastroTableSkeleton } from "@/features/cadastros/components/CadastroTableSkeleton"
import { useUrlFilters } from "@/features/cadastros/hooks/useUrlFilters"
import { useCompanies } from "@/features/companies/hooks/useCompanies"
import { useAdminUsers } from "@/features/users/hooks/useUsersAdmin"
import { AUDIT_GLOBAL_COMPANY } from "../constants"
import { AUDIT_PAGE_SIZE, useAuditLogs } from "../hooks/useAuditLogs"
import type { AuditLogDto } from "../types"
import { AUDIT_LOG_FILTER_SCHEMA, DEFAULT_AUDIT_LOG_FILTERS, hasAuditFilters, type AuditLogFiltersValues } from "../utils/audit-filters"
import { AuditLogDetailModal } from "./AuditLogDetailModal"
import { AuditLogFilters } from "./AuditLogFilters"
import { AuditLogTable } from "./AuditLogTable"
import { AuditLogCards } from "./AuditLogCards"
import { WIDE_LIST_QUERY } from "@/components/crm/wide-list"
import { useMediaQuery } from "@/hooks/useMediaQuery"
import { PAGE_TITLES } from "@/features/layout/page-titles"

/** Trilha de auditoria global: filtros na URL, paginação no servidor e detalhe com diff. */
export function AuditLogList() {
    const [filters, setFilters, resetFilters] = useUrlFilters(DEFAULT_AUDIT_LOG_FILTERS, AUDIT_LOG_FILTER_SCHEMA)
    const [page, setPage] = useState(1)
    const [selected, setSelected] = useState<AuditLogDto | null>(null)
    const [open, setOpen] = useState(false)
    const { data, isLoading, isError, refetch } = useAuditLogs(filters, page)
    const { data: users = [] } = useAdminUsers()
    const { data: companies = [] } = useCompanies()

    const userOptions = useMemo(() => users.map((user) => ({ value: user.id, label: user.nome || user.email })), [users])
    const companyOptions = useMemo(
        () => [{ value: AUDIT_GLOBAL_COMPANY, label: "Global" }, ...companies.map((company) => ({ value: company.id, label: company.nome }))],
        [companies],
    )

    const total = data?.total ?? 0
    const totalPages = Math.max(1, Math.ceil(total / AUDIT_PAGE_SIZE))
    const logs = data?.items ?? []

    // Tabela a partir de 768 px; abaixo, cards (ZC-57). `null` (hidratação): esqueleto.
    const isWide = useMediaQuery(WIDE_LIST_QUERY)
    const view = (log: AuditLogDto) => {
        setSelected(log)
        setOpen(true)
    }

    const changeFilters = (next: AuditLogFiltersValues) => {
        setFilters(next)
        setPage(1)
    }
    const clearFilters = () => {
        resetFilters()
        setPage(1)
    }

    return (
        <div className="flex flex-col gap-6">
            <CadastroHeader title={PAGE_TITLES.audit} description="Ações registradas em todas as empresas e na administração global" />
            <AuditLogFilters values={filters} onChange={changeFilters} onClear={clearFilters} total={total} users={userOptions} companies={companyOptions} />
            <CadastroTableCard>
                {isLoading || isWide === null ? (
                    <CadastroTableSkeleton columns={7} rows={8} />
                ) : isError ? (
                    <ErrorState onRetry={() => void refetch()} />
                ) : logs.length === 0 ? (
                    <EmptyState
                        icon={ScrollText}
                        title="Nenhum registro encontrado"
                        description={hasAuditFilters(filters) ? "Tente ajustar os filtros para ver mais resultados." : "Ainda não há ações registradas."}
                    />
                ) : (
                    <>
                        {isWide ? <AuditLogTable logs={logs} onView={view} /> : <AuditLogCards logs={logs} onView={view} />}
                        <div className="mt-4 flex flex-wrap items-center justify-between gap-2 border-t pt-4">
                            <p className="text-sm text-muted-foreground">
                                Página {page} de {totalPages} - Total: {total} registro{total !== 1 ? "s" : ""}
                            </p>
                            <div className="flex gap-2">
                                <Button size="sm" onClick={() => setPage((p) => Math.max(1, p - 1))} disabled={page <= 1}>
                                    Anterior
                                </Button>
                                <Button size="sm" onClick={() => setPage((p) => Math.min(totalPages, p + 1))} disabled={page >= totalPages}>
                                    Próxima
                                </Button>
                            </div>
                        </div>
                    </>
                )}
            </CadastroTableCard>
            <AuditLogDetailModal log={selected} open={open} onOpenChange={setOpen} />
        </div>
    )
}
