"use client"

import { motion, useReducedMotion } from "framer-motion"
import { cn } from "@/lib/utils"
import type { PlanTotalUsageDto } from "@/features/company-plan/types"
import { featureUsagePercent, usageLevel, type UsageLevel } from "@/features/company-plan/utils/usage-level"
import { guideTarget } from "@/features/guides/catalog/targets"
import { instanceUsageText } from "./instance-usage"

const BAR: Record<UsageLevel, string> = { ok: "bg-success-bold", alerta: "bg-warning-bold", critico: "bg-danger-bold" }

/**
 * Contador de instâncias do WhatsApp Web (ZC-47): "N de M instâncias" com a barra nas cores dos limiares do plano; sem
 * limite, só o total. A contagem é a mesma da guarda do servidor (ativas, fora as removidas).
 */
export function InstanceUsage({ usage }: { usage: PlanTotalUsageDto }) {
    const reduceMotion = useReducedMotion()
    const { item, limiares } = usage
    const percent = featureUsagePercent(item.feature, item.usado, item.limite)
    const level = usageLevel(percent, limiares)
    const text = instanceUsageText(item)
    return (
        <div className="space-y-1" data-testid="whatsapp-web-usage" data-level={item.limite === null ? "ilimitado" : level} {...guideTarget("whatsapp.web.uso")}>
            <motion.p key={text} initial={reduceMotion ? false : { opacity: 0, y: 2 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.18 }} className="text-xs font-medium tabular-nums text-muted-foreground">
                {text}
            </motion.p>
            {item.limite !== null && item.limite > 0 && (
                <div
                    role="progressbar"
                    aria-label="Instâncias de WhatsApp Web no plano"
                    aria-valuemin={0}
                    aria-valuemax={item.limite}
                    aria-valuenow={Math.min(item.usado, item.limite)}
                    aria-valuetext={text}
                    className="relative h-1.5 w-full overflow-hidden rounded-full bg-muted"
                >
                    <motion.div
                        className={cn("h-full rounded-full", BAR[level])}
                        initial={{ width: 0 }}
                        animate={{ width: `${Math.min(percent ?? 0, 100)}%` }}
                        transition={{ duration: reduceMotion ? 0 : 0.3, ease: "easeOut" }}
                    />
                </div>
            )}
        </div>
    )
}
