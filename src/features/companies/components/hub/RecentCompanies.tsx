"use client"

import Link from "next/link"
import { motion } from "framer-motion"
import { ChevronRight } from "lucide-react"
import { listContainer, listItem } from "@/components/motion/presets"
import type { HubEntry } from "../../utils/company-hub"
import { CompanySeal } from "@/features/layout/components/topbar/CompanySeal"
import { formatAccessFull, formatAccessTime } from "../../utils/company-hub"

/**
 * "Vistos recentemente" (#190): até 3 CRMs já abertos, do mais recente ao mais antigo, em cartões compactos lado
 * a lado (1 coluna no celular, 3 a partir do tablet): selo, nome e último acesso. O cartão inteiro abre o
 * Dashboard.
 */
type RecentCompany = Pick<HubEntry, "id" | "slug" | "nome" | "logoUrl" | "icone" | "corPrimaria" | "ultimoAcesso">

export function RecentCompanies({ companies }: { companies: readonly RecentCompany[] }) {
    return (
        <section aria-labelledby="hub-recentes" className="space-y-3">
            <h2 id="hub-recentes" className="text-base font-semibold text-foreground">
                Vistos recentemente
            </h2>
            <motion.ul variants={listContainer} initial="hidden" animate="visible" className="grid gap-3 sm:grid-cols-3">
                {companies.map((company) => (
                    <motion.li key={company.id} variants={listItem} className="flex">
                        <Link
                            href={`/${company.slug}`}
                            className="group flex min-w-0 flex-1 items-center gap-3 rounded-lg border border-border bg-card p-3 shadow-sm transition-shadow hover:shadow-md focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                        >
                            <CompanySeal logoUrl={company.logoUrl} icone={company.icone} color={company.corPrimaria} />
                            <span className="flex min-w-0 flex-1 flex-col">
                                <span className="truncate text-sm font-semibold text-foreground">{company.nome}</span>
                                {company.ultimoAcesso && (
                                    <time dateTime={company.ultimoAcesso} title={formatAccessFull(company.ultimoAcesso)} className="truncate text-xs tabular-nums text-muted-foreground">
                                        {formatAccessTime(company.ultimoAcesso)}
                                    </time>
                                )}
                            </span>
                            <ChevronRight className="h-4 w-4 shrink-0 text-muted-foreground transition-transform group-hover:translate-x-0.5 motion-reduce:transition-none" aria-hidden />
                        </Link>
                    </motion.li>
                ))}
            </motion.ul>
        </section>
    )
}
