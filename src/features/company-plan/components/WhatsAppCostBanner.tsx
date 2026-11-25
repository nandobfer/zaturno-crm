"use client"

import { useState } from "react"
import Link from "next/link"
import { useQueryClient } from "@tanstack/react-query"
import { AnimatePresence, motion, useReducedMotion } from "framer-motion"
import { Wallet, X } from "lucide-react"
import { useCompanyRealtime } from "@/lib/pusher/useCompanyRealtime"
import { useCompanySlug } from "@/features/companies/hooks/useCompanySlug"
import { usePermissions } from "@/features/users/hooks/usePermissions"
import { ALERTS_CHANGED_EVENT } from "@/features/alerts/constants"
import { useCostBanner, whatsAppCostKeys } from "@/features/whatsapp/costs/hooks/useWhatsAppCosts"
import { localDay } from "../utils/banner"
import { costBannerMessage, shouldShowCostBanner, type CostBannerDismissal } from "../utils/cost-banner"

const storageKey = (slug: string) => `zaturno:whatsapp-cost-banner:${slug}`

function readDismissal(slug: string): CostBannerDismissal | null {
    try {
        const raw = window.localStorage.getItem(storageKey(slug))
        return raw ? (JSON.parse(raw) as CostBannerDismissal) : null
    } catch {
        return null
    }
}

/**
 * Faixa vermelha do custo do WhatsApp (ZC-45), com a mesma aparência da faixa dos recursos do plano e podendo aparecer
 * junto dela: ligada no alerta de custo ("Mostrar a faixa vermelha no topo"), para quem vê o alerta. Fechada, volta no
 * dia seguinte ou quando o gasto sobe de faixa. Recarrega quando os alertas mudam.
 */
export function WhatsAppCostBanner() {
    const slug = useCompanySlug()
    const reduceMotion = useReducedMotion()
    const queryClient = useQueryClient()
    const { can } = usePermissions()
    const allowed = can("settings.whatsapp.costs.view") && can("alerts.view")
    const banner = useCostBanner(allowed)
    useCompanyRealtime({ [ALERTS_CHANGED_EVENT]: () => void queryClient.invalidateQueries({ queryKey: whatsAppCostKeys.banner(slug) }) })
    const [dismissal, setDismissal] = useState<CostBannerDismissal | null>(() => (typeof window === "undefined" ? null : readDismissal(slug)))
    const data = banner.data
    const visible = allowed && shouldShowCostBanner(data, dismissal, localDay(new Date()))

    const dismiss = () => {
        if (!data?.nivel) return
        const next = { dia: localDay(new Date()), nivel: data.nivel }
        setDismissal(next)
        try {
            window.localStorage.setItem(storageKey(slug), JSON.stringify(next))
        } catch {
            // Sem armazenamento local, a faixa fecha só até recarregar a página.
        }
    }

    return (
        <AnimatePresence initial={false}>
            {visible && data?.nivel && (
                <motion.div
                    key="whatsapp-cost-banner"
                    role="status"
                    data-testid="whatsapp-cost-banner"
                    initial={{ height: 0, opacity: 0 }}
                    animate={{ height: "auto", opacity: 1 }}
                    exit={{ height: 0, opacity: 0 }}
                    transition={{ duration: reduceMotion ? 0 : 0.2, ease: "easeOut" }}
                    className="shrink-0 overflow-hidden border-b border-[color-mix(in_oklab,var(--sp-text-danger)_35%,transparent)] bg-danger text-xs text-danger"
                >
                    <div className="flex flex-wrap items-center justify-center gap-x-3 gap-y-1 px-4 py-1.5">
                        <Wallet className="h-3.5 w-3.5 shrink-0" aria-hidden />
                        <span className="min-w-0">{costBannerMessage(data.nivel, data.percent ?? 0)}</span>
                        <Link
                            href={`/${slug}/configuracoes/whatsapp/custos`}
                            className="shrink-0 rounded-full border border-[color-mix(in_oklab,var(--sp-text-danger)_35%,transparent)] px-2 py-0.5 font-semibold transition-colors hover:bg-[color-mix(in_oklab,var(--sp-text-danger)_15%,transparent)]"
                        >
                            Ver custos
                        </Link>
                        <button
                            type="button"
                            onClick={dismiss}
                            aria-label="Fechar o aviso de custo do WhatsApp"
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
