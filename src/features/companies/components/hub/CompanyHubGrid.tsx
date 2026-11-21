"use client"

import { AnimatePresence, motion } from "framer-motion"
import { SearchX } from "lucide-react"
import { EmptyState } from "@/components/feedback/EmptyState"
import { listContainer, listItem } from "@/components/motion/presets"
import type { HubEntry, HubMode } from "../../utils/company-hub"
import { CompanyBrandCard } from "./CompanyBrandCard"

interface CompanyHubGridProps {
    mode: HubMode
    entries: readonly HubEntry[]
    searching: boolean
    cargo: string | null
    canView: boolean
    canEdit: boolean
    reduceMotion: boolean
    onClear: () => void
}

const found = (mode: HubMode, count: number) => {
    if (mode === "admin") return count === 1 ? "1 empresa encontrada" : `${count} empresas encontradas`
    return count === 1 ? "1 CRM encontrado" : `${count} CRMs encontrados`
}

/** Grade de cartões do hub (#190, #12): 1/2/3 colunas, entrada e saída animadas, anúncio do resultado e vazio da busca. */
export function CompanyHubGrid({ mode, entries, searching, cargo, canView, canEdit, reduceMotion, onClear }: CompanyHubGridProps) {
    const admin = mode === "admin"
    return (
        <>
            <p role="status" className="sr-only">
                {searching ? found(mode, entries.length) : ""}
            </p>
            {entries.length === 0 ? (
                <EmptyState
                    icon={SearchX}
                    title={admin ? "Nenhuma empresa encontrada" : "Nenhum CRM encontrado"}
                    description={admin ? "Ajuste ou limpe os filtros." : "Confira a grafia ou limpe a busca para ver todos os CRMs."}
                    actionLabel={admin ? "Limpar filtros" : "Limpar busca"}
                    onAction={onClear}
                />
            ) : (
                <motion.ul variants={listContainer} initial="hidden" animate="visible" className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">
                    <AnimatePresence initial={false} mode="popLayout">
                        {entries.map((entry) => (
                            <motion.li key={entry.id} variants={listItem} layout={reduceMotion ? false : "position"} exit="exit">
                                <CompanyBrandCard
                                    company={{ ...entry, cargo: entry.href ? cargo : null }}
                                    href={entry.href ?? undefined}
                                    blockedReason={entry.blockedReason}
                                    admin={
                                        canView && entry.admin
                                            ? { details: entry.admin, editHref: canEdit ? `/administracao/empresas/${entry.id}` : null }
                                            : undefined
                                    }
                                />
                            </motion.li>
                        ))}
                    </AnimatePresence>
                </motion.ul>
            )}
        </>
    )
}
