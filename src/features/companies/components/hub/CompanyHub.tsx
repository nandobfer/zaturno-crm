"use client"

import { useMemo } from "react"
import { AnimatePresence, motion, useReducedMotion } from "framer-motion"
import { SearchX } from "lucide-react"
import { EmptyState } from "@/components/feedback/EmptyState"
import { fadeUp, listContainer, listItem } from "@/components/motion/presets"
import { urlFilterCodecs, useUrlFilters, type UrlFilterSchema } from "@/features/cadastros/hooks/useUrlFilters"
import { PageHeader } from "@/features/layout/components/PageHeader"
import type { MeCompany } from "@/features/users/types"
import { useCompanyIdentityRealtime } from "../../hooks/useCompanyIdentityRealtime"
import { recentCompanies, searchCompanies } from "../../utils/company-hub"
import { CompanyBrandCard } from "./CompanyBrandCard"
import { HubSearch } from "./HubSearch"
import { RecentCompanies } from "./RecentCompanies"

interface HubFilters {
    busca: string
}

const DEFAULT_HUB_FILTERS: HubFilters = { busca: "" }
const HUB_FILTER_SCHEMA: UrlFilterSchema<HubFilters> = { busca: urlFilterCodecs.string() }

interface CompanyHubProps {
    companies: readonly MeCompany[]
    /** Cargo ativo mais alto de quem vê (canto da capa). */
    cargo: string | null
}

const found = (count: number) => (count === 1 ? "1 CRM encontrado" : `${count} CRMs encontrados`)

/**
 * Hub de CRMs (#190): "Seus CRMs", "Vistos recentemente" (fora da busca) e um cartão de marca por CRM, em ordem
 * alfabética. A busca fica na URL (`?busca=`) e o resultado é anunciado ao leitor de tela. Mudanças na
 * identidade de um CRM chegam em tempo real.
 */
export function CompanyHub({ companies, cargo }: CompanyHubProps) {
    const reduceMotion = useReducedMotion()
    const [filters, setFilters, resetFilters] = useUrlFilters(DEFAULT_HUB_FILTERS, HUB_FILTER_SCHEMA)
    useCompanyIdentityRealtime(companies)
    const searching = filters.busca.trim() !== ""
    const recents = useMemo(() => recentCompanies(companies), [companies])
    const visible = useMemo(() => searchCompanies(companies, filters.busca), [companies, filters.busca])

    return (
        <div className="mx-auto w-full max-w-6xl space-y-8">
            <PageHeader title="Seus CRMs" description="Cada empresa com a própria identidade. Escolha uma para começar." />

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
                        {searching ? "Resultado da busca" : "Todos os CRMs"}
                    </h2>
                    <HubSearch value={filters.busca} onChange={(busca) => setFilters({ busca })} />
                </div>
                <p role="status" className="sr-only">
                    {searching ? found(visible.length) : ""}
                </p>

                {visible.length === 0 ? (
                    <EmptyState
                        icon={SearchX}
                        title="Nenhum CRM encontrado"
                        description="Confira a grafia ou limpe a busca para ver todos os CRMs."
                        actionLabel="Limpar busca"
                        onAction={resetFilters}
                    />
                ) : (
                    <motion.ul variants={listContainer} initial="hidden" animate="visible" className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">
                        <AnimatePresence initial={false} mode="popLayout">
                            {visible.map((company) => (
                                <motion.li key={company.id} variants={listItem} layout={reduceMotion ? false : "position"} exit="exit">
                                    <CompanyBrandCard company={{ ...company, cargo }} href={`/${company.slug}`} />
                                </motion.li>
                            ))}
                        </AnimatePresence>
                    </motion.ul>
                )}
            </section>
        </div>
    )
}
