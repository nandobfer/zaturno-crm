"use client"

import { useMemo } from "react"
import { useRouter } from "next/navigation"
import { AnimatePresence, motion } from "framer-motion"
import { Building2, Plus } from "lucide-react"
import { CadastroHeader } from "@/features/cadastros/components/CadastroHeader"
import { useUrlFilters } from "@/features/cadastros/hooks/useUrlFilters"
import { CadastroTableCard } from "@/features/cadastros/components/CadastroTableCard"
import { CadastroTableSkeleton } from "@/features/cadastros/components/CadastroTableSkeleton"
import { StatusPill } from "@/features/cadastros/components/StatusPill"
import { TableAction } from "@/features/cadastros/components/TableAction"
import { EmptyState } from "@/components/feedback/EmptyState"
import { ErrorState } from "@/components/feedback/ErrorState"
import { listContainer, tableRow } from "@/components/motion/presets"
import { usePermissions } from "@/features/users/hooks/usePermissions"
import { useCompanies } from "../hooks/useCompanies"
import { COMPANY_FILTER_SCHEMA, DEFAULT_COMPANY_FILTERS, filterCompanies } from "../utils/company-filters"
import { CompanyFilters } from "./CompanyFilters"
import { PAGE_TITLES } from "@/features/layout/page-titles"
import { CompanySeal } from "@/features/layout/components/topbar/CompanySeal"

const TH = "text-left p-3 font-medium text-xs uppercase tracking-wider text-muted-foreground"

export function CompanyList() {
    const router = useRouter()
    const { can } = usePermissions()
    const { data: companies = [], isLoading, isError, refetch } = useCompanies()
    const [filters, setFilters, resetFilters] = useUrlFilters(DEFAULT_COMPANY_FILTERS, COMPANY_FILTER_SCHEMA)
    const filtered = useMemo(() => filterCompanies(companies, filters), [companies, filters])
    const hasFilters = filters.search.trim() !== "" || filters.status.length > 0

    return (
        <div className="flex flex-col gap-6">
            <CadastroHeader
                title={PAGE_TITLES.companies}
                description="Cada empresa é um CRM com identidade visual própria, acessado pelo seu identificador na URL"
                actionLabel={can("companies.edit") ? "Nova empresa" : undefined}
                onAction={() => router.push("/administracao/empresas/nova")}
                actionIcon={<Plus className="h-4 w-4" />}
            />
            <CompanyFilters values={filters} onChange={setFilters} onClear={resetFilters} total={filtered.length} />

            <CadastroTableCard>
                {isLoading ? (
                    <CadastroTableSkeleton columns={5} rows={5} />
                ) : isError ? (
                    <ErrorState onRetry={() => void refetch()} />
                ) : filtered.length === 0 ? (
                    <EmptyState
                        icon={Building2}
                        title={hasFilters ? "Nenhuma empresa encontrada" : "Nenhuma empresa cadastrada"}
                        description={hasFilters ? "Ajuste ou limpe os filtros." : "Cadastre a primeira empresa para começar."}
                        actionLabel={!hasFilters && can("companies.edit") ? "Nova empresa" : undefined}
                        onAction={() => router.push("/administracao/empresas/nova")}
                    />
                ) : (
                    <div className="overflow-x-auto">
                        <table className="w-full">
                            <thead>
                                <tr className="border-b">
                                    <th className={TH}>Empresa</th>
                                    <th className={TH}>Endereço</th>
                                    <th className={`${TH} w-24 text-center`}>Filiais</th>
                                    <th className={`${TH} w-24 text-center`}>Usuários</th>
                                    <th className={`${TH} w-28`}>Status</th>
                                    <th className={`${TH} w-20 text-right`}>Ações</th>
                                </tr>
                            </thead>
                            <motion.tbody variants={listContainer} initial="hidden" animate="visible">
                                <AnimatePresence initial={false}>
                                    {filtered.map((company) => (
                                        <motion.tr key={company.id} variants={tableRow} exit="exit" className="border-b transition-colors hover:bg-muted/50">
                                            <td className="p-3">
                                                <div className="flex items-center gap-3">
                                                    <CompanySeal logoUrl={company.logoUrl} icone={company.icone} color={company.corPrimaria} />
                                                    <div className="min-w-0">
                                                        <p className="truncate font-medium">{company.nome}</p>
                                                        {company.entrada && (
                                                            <span className="text-[11px] font-medium text-primary">Empresa de entrada</span>
                                                        )}
                                                    </div>
                                                </div>
                                            </td>
                                            <td className="p-3 font-mono text-xs text-muted-foreground">/{company.slug}</td>
                                            <td className="p-3 text-center text-sm tabular-nums">{company.filiaisCount}</td>
                                            <td className="p-3 text-center text-sm tabular-nums">{company.usuariosCount}</td>
                                            <td className="p-3">
                                                <StatusPill active={company.ativa} activeLabel="Ativa" inactiveLabel="Inativa" />
                                            </td>
                                            <td className="p-3 text-right">
                                                <TableAction type={can("companies.edit") ? "edit" : "visualize"} onClick={() => router.push(`/administracao/empresas/${company.id}`)} />
                                            </td>
                                        </motion.tr>
                                    ))}
                                </AnimatePresence>
                            </motion.tbody>
                        </table>
                    </div>
                )}
            </CadastroTableCard>
        </div>
    )
}
