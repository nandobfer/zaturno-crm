"use client"

import { useMemo } from "react"
import Link from "next/link"
import { AnimatePresence, motion, useReducedMotion } from "framer-motion"
import { Plus } from "lucide-react"
import { Button } from "@/components/zaturno/button"
import { ErrorState } from "@/components/feedback/ErrorState"
import { fadeUp } from "@/components/motion/presets"
import { urlFilterCodecs, useUrlFilters, type UrlFilterSchema } from "@/features/cadastros/hooks/useUrlFilters"
import { PageHeader } from "@/features/layout/components/PageHeader"
import { PAGE_TITLES } from "@/features/layout/page-titles"
import type { MeCompany } from "@/features/users/types"
import { useCompanyIdentityRealtime } from "../../hooks/useCompanyIdentityRealtime"
import { useHubEntries } from "../../hooks/useHubEntries"
import { recentCompanies, searchCompanies, type HubMode } from "../../utils/company-hub"
import { COMPANY_STATUS, filterCompanies, planFilterOptions, type CompanyStatus } from "../../utils/company-filters"
import { CompanyFilters } from "../CompanyFilters"
import { CompanyHubGrid } from "./CompanyHubGrid"
import { CompanyHubSkeleton } from "./CompanyHubSkeleton"
import { HubEmptyState, NEW_COMPANY_HREF } from "./HubEmptyState"
import { HubSearch } from "./HubSearch"
import { RecentCompanies } from "./RecentCompanies"

interface HubFilters {
    busca: string
    status: CompanyStatus[]
    plano: string[]
}

const DEFAULT_HUB_FILTERS: HubFilters = { busca: "", status: [], plano: [] }
const HUB_FILTER_SCHEMA: UrlFilterSchema<HubFilters> = {
    busca: urlFilterCodecs.string(),
    status: urlFilterCodecs.strings(COMPANY_STATUS),
    plano: urlFilterCodecs.strings(),
}

const HEADER = {
    home: { title: "Seus CRMs", description: "Cada empresa com a própria identidade. Escolha uma para começar." },
    admin: { title: PAGE_TITLES.companies, description: "Cada empresa é um CRM com identidade visual própria, acessado pelo seu identificador na URL" },
} as const

interface CompanyHubProps {
    /** `home` (`/`, padrão): os CRMs acessíveis; `admin` (`/administracao/empresas`): todas as empresas do cadastro. */
    mode?: HubMode
    /** CRMs acessíveis vindos da página (início); na administração vêm do usuário atual. */
    companies?: readonly MeCompany[]
    /** Cargo ativo mais alto de quem vê (canto da capa); na administração, calculado no navegador. */
    cargo?: string | null
}

/**
 * Hub de empresas único (#190, #12): o mesmo componente no início e na administração. "Vistos recentemente" (fora
 * da busca) e um cartão de marca por CRM, em ordem alfabética, com a busca na URL (`?busca=`) anunciada ao leitor
 * de tela. Quem tem `companies.view` vê também os dados do cadastro nos cartões; com `companies.edit`, "Nova empresa"
 * e "Editar". Na administração, a lista inclui inativas e sem vínculo, com filtros de status (`?status=`) e de plano em vigor (`?plano=`, ZC-12) e busca
 * por nome ou identificador. Mudanças na identidade de um CRM chegam em tempo real.
 */
export function CompanyHub({ mode = "home", companies, cargo }: CompanyHubProps) {
    const reduceMotion = useReducedMotion()
    const hub = useHubEntries(mode, companies, cargo)
    const [filters, setFilters, resetFilters] = useUrlFilters(DEFAULT_HUB_FILTERS, HUB_FILTER_SCHEMA)
    useCompanyIdentityRealtime(hub.accessible)
    const admin = mode === "admin"
    const searching = filters.busca.trim() !== "" || (admin && (filters.status.length > 0 || filters.plano.length > 0))
    const recents = useMemo(() => recentCompanies(hub.entries.filter((entry) => entry.href)), [hub.entries])
    const visible = useMemo(
        () => (admin ? filterCompanies(hub.entries, { search: filters.busca, status: filters.status, plano: filters.plano }) : searchCompanies(hub.entries, filters.busca)),
        [admin, hub.entries, filters.busca, filters.status, filters.plano],
    )
    const planOptions = useMemo(() => (admin ? planFilterOptions(hub.entries) : []), [admin, hub.entries])
    const empty = !hub.isLoading && !hub.isError && hub.entries.length === 0
    // Sem `companies.view` o cadastro não é buscado: não dá para afirmar que não há empresas.
    const emptyReason = admin || hub.registryCount === 0 ? "none" : hub.registryCount === null ? "no-crm" : "no-access"

    return (
        <div className="mx-auto w-full max-w-6xl space-y-8">
            <PageHeader
                title={HEADER[mode].title}
                description={HEADER[mode].description}
                actions={
                    hub.canEdit && (
                        <Button asChild appearance="primary">
                            <Link href={NEW_COMPANY_HREF}>
                                <Plus className="h-4 w-4" aria-hidden />
                                Nova empresa
                            </Link>
                        </Button>
                    )
                }
            />

            {hub.isLoading ? (
                <CompanyHubSkeleton />
            ) : hub.isError ? (
                <ErrorState onRetry={hub.refetch} />
            ) : empty ? (
                <HubEmptyState reason={emptyReason} canEdit={hub.canEdit} />
            ) : (
                <>
                    <AnimatePresence initial={false}>
                        {!searching && recents.length > 0 && (
                            <motion.div key="recentes" variants={fadeUp} initial="hidden" animate="visible" exit="exit">
                                <RecentCompanies companies={recents} />
                            </motion.div>
                        )}
                    </AnimatePresence>

                    <section aria-labelledby="hub-todos" className="space-y-4">
                        <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
                            <h2 id="hub-todos" className="text-base font-semibold text-foreground">
                                {searching ? "Resultado da busca" : admin ? "Todas as empresas" : "Todos os CRMs"}
                            </h2>
                            {!admin && <HubSearch value={filters.busca} onChange={(busca) => setFilters((current) => ({ ...current, busca }))} />}
                        </div>
                        {admin && (
                            <CompanyFilters
                                values={{ search: filters.busca, status: filters.status, plano: filters.plano }}
                                onChange={(values) => setFilters({ busca: values.search, status: values.status, plano: values.plano })}
                                onClear={resetFilters}
                                total={visible.length}
                                planOptions={planOptions}
                            />
                        )}
                        <CompanyHubGrid
                            mode={mode}
                            entries={visible}
                            searching={searching}
                            cargo={hub.cargo}
                            canView={hub.canView}
                            canEdit={hub.canEdit}
                            reduceMotion={Boolean(reduceMotion)}
                            onClear={resetFilters}
                        />
                    </section>
                </>
            )}
        </div>
    )
}
