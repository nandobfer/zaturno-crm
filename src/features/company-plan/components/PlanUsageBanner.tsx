"use client"

import { useMemo, useState } from "react"
import Link from "next/link"
import { AnimatePresence, motion, useReducedMotion } from "framer-motion"
import { Gauge, X } from "lucide-react"
import { useCompanySlug } from "@/features/companies/hooks/useCompanySlug"
import { usePermissions } from "@/features/users/hooks/usePermissions"
import { MY_PLAN_PATH } from "../constants"
import { useCompanyPlanOverview } from "../hooks/useCompanyPlan"
import { useCompanyPlanRealtime } from "../hooks/useCompanyPlanRealtime"
import { localDay, redUsages, shouldShowBanner, type BannerDismissal } from "../utils/banner"
import { planBannerMessage } from "../utils/usage-level"

const storageKey = (slug: string) => `zaturno:plan-banner:${slug}`

function readDismissal(slug: string): BannerDismissal | null {
    try {
        const raw = window.localStorage.getItem(storageKey(slug))
        return raw ? (JSON.parse(raw) as BannerDismissal) : null
    } catch {
        return null
    }
}

/**
 * Faixa no topo do app quando algum recurso do plano entra no vermelho (ZC-12), para quem tem "Ver plano e consumo".
 * Pode ser fechada: volta no dia seguinte ou quando outro recurso entra no vermelho.
 */
export function PlanUsageBanner() {
    const slug = useCompanySlug()
    const reduceMotion = useReducedMotion()
    const allowed = usePermissions().can("company_plan.view")
    const overview = useCompanyPlanOverview(allowed)
    useCompanyPlanRealtime(allowed)
    // Só o navegador lê o armazenamento; a faixa depende da consulta do cliente, então não há diferença na hidratação.
    const [dismissal, setDismissal] = useState<BannerDismissal | null>(() => (typeof window === "undefined" ? null : readDismissal(slug)))

    const red = useMemo(() => (overview.data ? redUsages(overview.data.uso, overview.data.limiares) : []), [overview.data])
    const visible = allowed && shouldShowBanner(red, dismissal, localDay(new Date()))
    const top = red[0]

    const dismiss = () => {
        const next = { dia: localDay(new Date()), features: red.map((item) => item.feature) }
        setDismissal(next)
        try {
            window.localStorage.setItem(storageKey(slug), JSON.stringify(next))
        } catch {
            // Sem armazenamento local, a faixa fecha só até recarregar a página.
        }
    }

    return (
        <AnimatePresence initial={false}>
            {visible && top && (
                <motion.div
                    key="plan-usage-banner"
                    role="status"
                    data-testid="plan-usage-banner"
                    initial={{ height: 0, opacity: 0 }}
                    animate={{ height: "auto", opacity: 1 }}
                    exit={{ height: 0, opacity: 0 }}
                    transition={{ duration: reduceMotion ? 0 : 0.2, ease: "easeOut" }}
                    className="shrink-0 overflow-hidden border-b border-[color-mix(in_oklab,var(--sp-text-danger)_35%,transparent)] bg-danger text-xs text-danger"
                >
                    <div className="flex flex-wrap items-center justify-center gap-x-3 gap-y-1 px-4 py-1.5">
                        <Gauge className="h-3.5 w-3.5 shrink-0" aria-hidden />
                        <span className="min-w-0">{planBannerMessage(top.feature, top.percent)}</span>
                        <Link
                            href={`/${slug}${MY_PLAN_PATH}`}
                            className="shrink-0 rounded-full border border-[color-mix(in_oklab,var(--sp-text-danger)_35%,transparent)] px-2 py-0.5 font-semibold transition-colors hover:bg-[color-mix(in_oklab,var(--sp-text-danger)_15%,transparent)]"
                        >
                            Ver meu plano
                        </Link>
                        <button
                            type="button"
                            onClick={dismiss}
                            aria-label="Fechar o aviso do plano"
                            className="flex shrink-0 items-center rounded-full p-0.5 transition-colors hover:bg-[color-mix(in_oklab,var(--sp-text-danger)_15%,transparent)]"
                        >
                            <X className="h-3 w-3" aria-hidden />
                        </button>
                    </div>
                </motion.div>
            )}
        </AnimatePresence>
    )
}
