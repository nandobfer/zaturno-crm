"use client"

import { motion, useReducedMotion } from "framer-motion"
import { EmptyState } from "@/components/zaturno/empty-state"
import { PageHeader } from "@/features/layout/components/PageHeader"
import { CompanyBrandCard } from "@/features/companies/components/hub/CompanyBrandCard"
import { MY_PLAN_CATALOG_PATH } from "@/features/company-plan/constants"
import type { PublicPlanDto } from "@/features/plans/types"
import { BILLING_MESSAGES } from "../constants"
import type { SubscribableCompany } from "../services/subscribe-companies"

interface SubscribeCompanyPickerProps {
    plan: PublicPlanDto
    ciclo: "mensal" | "anual"
    companies: SubscribableCompany[]
    cargo: string | null
}

const NO_PERMISSION_REASON = "Você não tem permissão para assinar planos nesta empresa."

/**
 * Escolha da empresa em `/assinar` (ZC-23, §6.3): os cartões do hub, com as empresas em que a pessoa não pode assinar
 * desabilitadas e com o motivo. Sem nenhuma permitida, a mensagem da especificação.
 */
export function SubscribeCompanyPicker({ plan, ciclo, companies, cargo }: SubscribeCompanyPickerProps) {
    const reduced = useReducedMotion()
    const anyAllowed = companies.some((item) => item.podeAssinar)
    return (
        <div className="flex flex-col gap-6">
            <PageHeader title={`Assinar o plano ${plan.nome}`} description={`Cobrança ${ciclo}. Escolha a empresa que vai assinar.`} />
            {!anyAllowed ? (
                <EmptyState icon="lock" title={BILLING_MESSAGES.noPermissionAnyCompany} description="Peça a quem administra a empresa para assinar o plano." />
            ) : (
                <ul className="grid gap-300 sm:grid-cols-2 xl:grid-cols-3" aria-label="Empresas">
                    {companies.map(({ company, podeAssinar }, index) => (
                        <motion.li
                            key={company.id}
                            initial={reduced ? false : { opacity: 0, y: 8 }}
                            animate={{ opacity: 1, y: 0 }}
                            transition={{ duration: 0.2, delay: reduced ? 0 : Math.min(index, 8) * 0.03 }}
                        >
                            <CompanyBrandCard
                                company={{ ...company, cargo, alcance: company.alcance }}
                                href={podeAssinar ? `/${company.slug}${MY_PLAN_CATALOG_PATH}?assinar=${encodeURIComponent(plan.id)}&ciclo=${ciclo}` : undefined}
                                blockedReason={podeAssinar ? null : NO_PERMISSION_REASON}
                            />
                        </motion.li>
                    ))}
                </ul>
            )}
        </div>
    )
}
