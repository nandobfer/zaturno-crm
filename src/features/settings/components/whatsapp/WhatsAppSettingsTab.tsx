"use client"

import { AnimatePresence, motion } from "framer-motion"
import { MessageCircle } from "lucide-react"
import { Skeleton } from "@/components/ui/skeleton"
import { ErrorState } from "@/components/feedback/ErrorState"
import { apiErrorMessage } from "@/lib/api"
import { tabMotionProps } from "@/features/cadastros/motion/tab-motion"
import { usePermissions } from "@/features/users/hooks/usePermissions"
import { useCompanySlug } from "@/features/companies/hooks/useCompanySlug"
import { useTabRoute } from "@/features/layout/tabs/useTabRoute"
import type { WhatsAppNumberDto } from "@/features/whatsapp/numbers/types"
import { channelTabOf, settingsPath, type WhatsAppSettingsTab as WhatsAppTab } from "../../tabs"
import { useWhatsAppNumberRealtime, useWhatsAppNumbers } from "../../hooks/useWhatsAppSettings"
import { WhatsAppChannelTabs } from "./WhatsAppChannelTabs"
import { MetaApiPanel } from "./meta/MetaApiPanel"
import { WhatsAppWebTab } from "./web/WhatsAppWebTab"

/** Subtítulo do card: quantos números estão ativos. */
export function activeNumbersLabel(numbers: readonly Pick<WhatsAppNumberDto, "ativo">[]): string {
    if (!numbers.length) return "Nenhum número cadastrado"
    const active = numbers.filter((number) => number.ativo).length
    return active === 1 ? "1 número ativo" : `${active} números ativos`
}

/**
 * Aba WhatsApp (ZC-37). R1 (dono, 25/11/2026, ZC-47): duas abas de canal — "Meta API" (`/whatsapp/meta` com
 * "Números da empresa"; `/whatsapp/templates` e `/whatsapp/custos` continuam no mesmo caminho, com a aba Meta API
 * destacada) e "WhatsApp Web" (`/whatsapp/web`). `/whatsapp`, `/whatsapp/numeros` e o antigo `/numero` caem em `/meta`.
 */
export function WhatsAppSettingsTab() {
    const { can } = usePermissions()
    const slug = useCompanySlug()
    const { data: numbers, isLoading, isError, error, refetch } = useWhatsAppNumbers()
    useWhatsAppNumberRealtime()
    const active = (numbers ?? []).filter((number) => number.ativo)
    // Custos (ZC-45): com número cadastrado (ativo ou não) e a chave de custos.
    const showCosts = Boolean(numbers?.length) && can("settings.whatsapp.costs.view")
    const visible: WhatsAppTab[] | null =
        isLoading || numbers === undefined ? null : (["meta", ...(active.length ? ["templates"] : []), ...(showCosts ? ["custos"] : []), "web"] as WhatsAppTab[])
    const { active: tab, go } = useTabRoute<WhatsAppTab>(settingsPath(slug, "whatsapp"), visible, { legacyParam: "aba" })

    if (isLoading || (!isError && numbers !== undefined && !tab)) {
        return (
            <div className="space-y-3 rounded-md border bg-card p-4" aria-busy="true">
                <Skeleton className="h-8 w-full" />
                <Skeleton className="h-16 w-full" />
                <Skeleton className="h-16 w-full" />
            </div>
        )
    }
    if (isError || numbers === undefined) {
        return (
            <div className="rounded-md border bg-card">
                <ErrorState title="Não foi possível carregar o WhatsApp da empresa" description={apiErrorMessage(error, "Verifique a conexão e tente novamente.")} onRetry={() => void refetch()} />
            </div>
        )
    }

    if (!tab) return null
    const channel = channelTabOf(tab)

    return (
        <section className="space-y-3 rounded-md border bg-card p-4">
            <div className="min-w-0">
                <h2 className="flex items-center gap-2 text-sm font-semibold">
                    <MessageCircle className="h-4 w-4 text-primary" aria-hidden /> WhatsApp da empresa
                </h2>
                <p className="truncate text-xs text-muted-foreground">{activeNumbersLabel(numbers)}</p>
            </div>
            <WhatsAppChannelTabs value={channel} onChange={(next) => go(next === "web" ? "web" : "meta")} />
            <AnimatePresence mode="wait" initial={false}>
                <motion.div key={channel} {...tabMotionProps}>
                    {channel === "web" ? <WhatsAppWebTab /> : <MetaApiPanel numbers={numbers} tab={tab === "web" ? "meta" : tab} showCosts={showCosts} onTabChange={go} />}
                </motion.div>
            </AnimatePresence>
        </section>
    )
}
