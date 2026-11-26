"use client"

import { AnimatePresence, motion } from "framer-motion"
import { Award } from "lucide-react"
import { Switch } from "@/components/zaturno/switch"
import { getColor } from "@/lib/constants/color-palette"
import { cn } from "@/lib/utils"
import { ToggleChip, toggleIn } from "@/features/campaigns/components/wizard/ToggleChip"
import { INDICATION_DISABLED_MESSAGE, INDICATION_LABELS, INDICATION_REASONS, NO_CLASS, NO_CLASS_LABEL, REPURCHASE_LABELS, REPURCHASE_STATUSES, type IndicationReason } from "../../constants"
import type { ClassificadorSegment } from "../../schemas"
import type { ClassificadorStatusDto } from "../../types"

interface ClassificadorSegmentFiltersProps {
    value: ClassificadorSegment | null | undefined
    onChange: (next: ClassificadorSegment | null) => void
    status: ClassificadorStatusDto
    /** A campanha já tem oferta ou produtos (sem eles, "Indicados" fica desabilitado). */
    hasProducts: boolean
    disabled?: boolean
}

const reveal = { initial: { opacity: 0, height: 0 }, animate: { opacity: 1, height: "auto" }, exit: { opacity: 0, height: 0 }, transition: { duration: 0.2 } }

/** Motivos oferecidos: sem par ativo, Afinidade não aparece. */
export const availableReasons = (afinsAtivos: boolean): IndicationReason[] => INDICATION_REASONS.filter((reason) => reason !== "afinidade" || afinsAtivos)

/** Remove o que ficou vazio (o filtro some do segmento). */
function clean(next: ClassificadorSegment): ClassificadorSegment | null {
    const value: ClassificadorSegment = {
        ...(next.classes?.length ? { classes: next.classes } : {}),
        ...(next.recompra?.length ? { recompra: next.recompra } : {}),
        ...(next.indicados ? { indicados: next.indicados } : {}),
    }
    return Object.keys(value).length ? value : null
}

/**
 * Filtros do Agente Classificador no segmento (só com ele ligado): Classe, Recompra e Indicados pelo
 * Classificador (motivos, todos marcados por padrão). Sem oferta nem produtos, "Indicados" fica desabilitado.
 */
export function ClassificadorSegmentFilters({ value, onChange, status, hasProducts, disabled }: ClassificadorSegmentFiltersProps) {
    const current = value ?? {}
    const set = (patch: Partial<ClassificadorSegment>) => onChange(clean({ ...current, ...patch }))
    const reasons = availableReasons(status.afinsAtivos)
    const indicados = current.indicados ?? null
    const disponivel = hasProducts
    const classOptions = [...status.classes.map((item) => ({ value: item.id, label: item.nome, cor: item.cor })), { value: NO_CLASS, label: NO_CLASS_LABEL, cor: "cinza" }]

    return (
        <div className="space-y-4 rounded-md border border-[color-mix(in_oklab,var(--sp-text-brand)_25%,transparent)] bg-brand-subtlest p-3" data-testid="classificador-segment">
            <p className="flex items-center gap-2 text-sm font-semibold">
                <Award className="h-4 w-4 text-brand" aria-hidden /> Agente Classificador
            </p>
            <div className="space-y-1.5">
                <span className="text-sm font-medium leading-none" id="segment-classificador-class">
                    Classe
                </span>
                <div className="flex flex-wrap gap-2" role="group" aria-labelledby="segment-classificador-class">
                    {classOptions.map((option) => (
                        <ToggleChip key={option.value} active={(current.classes ?? []).includes(option.value)} disabled={disabled} onToggle={() => set({ classes: toggleIn(current.classes, option.value) })}>
                            <span className={cn("mr-1 inline-block h-2 w-2 rounded-full")} style={{ backgroundColor: getColor(option.cor).hex }} aria-hidden />
                            {option.label}
                        </ToggleChip>
                    ))}
                </div>
            </div>
            <div className="space-y-1.5">
                <span className="text-sm font-medium leading-none" id="segment-classificador-repurchase">
                    Recompra
                </span>
                <div className="flex flex-wrap gap-2" role="group" aria-labelledby="segment-classificador-repurchase">
                    {REPURCHASE_STATUSES.map((item) => (
                        <ToggleChip key={item} active={(current.recompra ?? []).includes(item)} disabled={disabled} onToggle={() => set({ recompra: toggleIn(current.recompra, item) })}>
                            {REPURCHASE_LABELS[item]}
                        </ToggleChip>
                    ))}
                </div>
            </div>
            <div className="space-y-2">
                <Switch id="segment-classificador-indicated" label="Indicados pelo Classificador" checked={Boolean(indicados) && disponivel} disabled={disabled || !disponivel} onCheckedChange={(on) => set({ indicados: on ? { motivos: reasons } : null })} />
                <AnimatePresence initial={false} mode="wait">
                    {!hasProducts ? (
                        <motion.p key="off" {...reveal} className="overflow-hidden text-xs text-muted-foreground">
                            {INDICATION_DISABLED_MESSAGE}
                        </motion.p>
                    ) : indicados ? (
                        <motion.div key="reasons" {...reveal} className="flex flex-wrap gap-2 overflow-hidden" role="group" aria-label="Motivos de indicação">
                            {reasons.map((reason) => (
                                <ToggleChip
                                    key={reason}
                                    active={indicados.motivos.includes(reason)}
                                    disabled={disabled || (indicados.motivos.length === 1 && indicados.motivos.includes(reason))}
                                    onToggle={() => set({ indicados: { motivos: toggleIn(indicados.motivos, reason) } })}
                                >
                                    {INDICATION_LABELS[reason]}
                                </ToggleChip>
                            ))}
                        </motion.div>
                    ) : null}
                </AnimatePresence>
            </div>
        </div>
    )
}
