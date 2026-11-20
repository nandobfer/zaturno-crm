"use client"

import { useState } from "react"
import Link from "next/link"
import { useRouter } from "next/navigation"
import { AnimatePresence, motion } from "framer-motion"
import { IconButton } from "@/components/zaturno/button"
import { Icon } from "@/components/zaturno/icons/icon"
import { Popover } from "@/components/zaturno/popover"
import { Skeleton } from "@/components/zaturno/skeleton"
import { OptionTabs } from "@/components/crm/option-tabs"
import { formatBadge } from "@/features/layout/navigation"
import { useCompanySlug } from "@/features/companies/hooks/useCompanySlug"
import { usePermissions } from "@/features/users/hooks/usePermissions"
import type { AlertView } from "../../constants"
import type { AlertDto } from "../../types"
import { useAlertSummary, useCloseAlert } from "../../hooks/useAlerts"
import { IgnoreAlertDialog } from "../IgnoreAlertDialog"
import { AlertsPanelList } from "./AlertsPanelList"

/** Sino da barra superior dentro de um CRM (#166): número de alertas abertos da pessoa e o painel. */
export function AlertsBell() {
    const slug = useCompanySlug()
    const router = useRouter()
    const { can } = usePermissions()
    const summary = useAlertSummary()
    const close = useCloseAlert()
    const [open, setOpen] = useState(false)
    const [chosen, setChosen] = useState<AlertView | null>(null)
    const [ignoring, setIgnoring] = useState<AlertDto | null>(null)
    const data = summary.data
    const count = data?.meus ?? 0
    // Sem alertas próprios, o painel abre em Equipe (para quem vê a equipe).
    const tab: AlertView = data?.podeVerEquipe ? (chosen ?? (count === 0 && (data.equipe ?? 0) > 0 ? "equipe" : "meus")) : "meus"
    const items = tab === "equipe" ? (data?.itensEquipe ?? []) : (data?.itensMeus ?? [])
    const total = tab === "equipe" ? (data?.equipe ?? 0) : count
    const label = count ? `Alertas: ${count === 1 ? "1 alerta aberto" : `${count} alertas abertos`}` : "Alertas"
    const listHref = `/${slug}/alertas${tab === "equipe" ? "?visao=equipe" : ""}`

    const openAlert = (alert: AlertDto) => {
        setOpen(false)
        router.push(`/${slug}/alertas?${tab === "equipe" ? "visao=equipe&" : ""}alerta=${alert.id}`)
    }

    return (
        <span className="relative flex" data-testid="alerts-bell">
            <Popover
                title="Alertas"
                align="end"
                width="26rem"
                open={open}
                onOpenChange={(next) => {
                    setOpen(next)
                    if (!next) setChosen(null)
                }}
                trigger={<IconButton icon="bell" label={label} isSelected={open} />}
                className="max-h-[min(36rem,calc(100dvh-5rem))] overflow-y-auto"
            >
                <div className="flex flex-col gap-150">
                    {data?.podeVerEquipe && (
                        <OptionTabs
                            aria-label="Alertas de quem"
                            value={tab}
                            onChange={setChosen}
                            options={[
                                { value: "meus", label: `Meus · ${formatBadge(count)}` },
                                { value: "equipe", label: `Equipe · ${formatBadge(data.equipe ?? 0)}` },
                            ]}
                        />
                    )}
                    {summary.isLoading ? (
                        <div className="flex flex-col gap-100" aria-busy="true" aria-label="Carregando alertas">
                            <Skeleton shape="rect" height="3rem" />
                            <Skeleton shape="rect" height="3rem" />
                        </div>
                    ) : summary.isError ? (
                        <p className="text-body-small text-subtle">Não foi possível carregar os alertas. Tente de novo em instantes.</p>
                    ) : (
                        <AlertsPanelList
                            alerts={items}
                            canAct={can("alerts.resolve")}
                            onOpen={openAlert}
                            onResolve={(alert) => close.mutate({ id: alert.id, acao: "resolve" })}
                            onIgnore={(alert) => setIgnoring(alert)}
                        />
                    )}
                    <div className="-mx-200 -mb-200 flex items-center justify-between gap-150 border-t border-default bg-surface-sunken px-200 py-150">
                        <Link href={listHref} onClick={() => setOpen(false)} className="inline-flex items-center gap-075 text-body font-semibold text-link">
                            {total > items.length ? `Ver todos os ${formatBadge(total)} alertas` : "Ver todos os alertas"}
                            <Icon name="arrow-right" size="sm" />
                        </Link>
                        {can("settings.alerts.view") && (
                            <Link href={`/${slug}/configuracoes?secao=alertas`} onClick={() => setOpen(false)} className="text-body-small text-subtle hover:text-default">
                                Configurar
                            </Link>
                        )}
                    </div>
                </div>
            </Popover>
            <AnimatePresence>
                {count > 0 && (
                    <motion.span
                        key="badge"
                        aria-hidden
                        initial={{ scale: 0.6, opacity: 0 }}
                        animate={{ scale: 1, opacity: 1 }}
                        exit={{ scale: 0.6, opacity: 0 }}
                        transition={{ duration: 0.2 }}
                        className="pointer-events-none absolute -top-050 -right-050 flex h-[18px] min-w-[18px] items-center justify-center rounded-circle border-2 border-(--sp-elevation-surface) bg-danger-bold px-050 text-[10px] leading-none font-bold text-inverse"
                    >
                        {formatBadge(count)}
                    </motion.span>
                )}
            </AnimatePresence>
            <IgnoreAlertDialog alert={ignoring} onOpenChange={(next) => !next && setIgnoring(null)} onConfirm={(id, values) => close.mutate({ id, acao: "ignore", data: values })} />
        </span>
    )
}
