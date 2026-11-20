"use client"

import { AnimatePresence, motion } from "framer-motion"
import { Icon } from "@/components/zaturno/icons/icon"
import { Lozenge } from "@/components/zaturno/lozenge"
import { listItem } from "@/components/motion/presets"
import { ALERT_BAND_APPEARANCE, ALERT_BAND_LABELS, ALERT_MESSAGES } from "../../constants"
import type { AlertDto } from "../../types"
import { groupByBand, timeAgo } from "../../utils/alert-display"
import { AlertActions } from "../AlertActions"
import { AlertIcon } from "../AlertIcon"

interface AlertsPanelListProps {
    alerts: readonly AlertDto[]
    canAct: boolean
    onOpen: (alert: AlertDto) => void
    onResolve: (alert: AlertDto) => void
    onIgnore: (alert: AlertDto) => void
}

/** Alertas do painel do sino nas faixas Agir agora / Atenção / Acompanhar (só as que têm alertas). */
export function AlertsPanelList({ alerts, canAct, onOpen, onResolve, onIgnore }: AlertsPanelListProps) {
    if (!alerts.length) {
        return (
            <div className="flex flex-col items-center gap-100 py-300 text-center">
                <Icon name="circle-check" size="lg" className="text-icon-success" />
                <p className="text-body text-subtle">{ALERT_MESSAGES.emptyPanel}</p>
            </div>
        )
    }
    return (
        <div className="-mx-200 flex flex-col">
            {groupByBand(alerts).map((band) => (
                <section key={band.faixa} aria-labelledby={`sino-faixa-${band.faixa}`} className="border-t border-default first:border-t-0">
                    <h3 id={`sino-faixa-${band.faixa}`} className="flex items-center gap-100 px-200 pt-150 pb-050">
                        <Lozenge appearance={ALERT_BAND_APPEARANCE[band.faixa]}>{ALERT_BAND_LABELS[band.faixa].titulo}</Lozenge>
                        <span className="text-body-small font-normal text-subtlest">{ALERT_BAND_LABELS[band.faixa].descricao}</span>
                    </h3>
                    <ul className="flex flex-col">
                        <AnimatePresence initial={false}>
                            {band.itens.map((alert) => (
                                <motion.li key={alert.id} variants={listItem} initial="hidden" animate="visible" exit="exit" className="flex items-start gap-150 px-200 py-100 hover:bg-neutral-subtle-hovered">
                                    <AlertIcon tipo={alert.tipo} faixa={alert.faixa} />
                                    <button type="button" onClick={() => onOpen(alert)} className="min-w-0 flex-1 rounded-100 text-left focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring">
                                        <span className="block truncate text-body font-semibold text-default">{alert.titulo}</span>
                                        <span className="mt-025 block truncate text-body-small text-subtlest">
                                            {alert.tipoLabel} · {timeAgo(alert.problemaDesde)}
                                        </span>
                                    </button>
                                    {canAct && <AlertActions onResolve={() => onResolve(alert)} onIgnore={() => onIgnore(alert)} canIgnore={alert.ignoravel} />}
                                </motion.li>
                            ))}
                        </AnimatePresence>
                    </ul>
                </section>
            ))}
        </div>
    )
}
