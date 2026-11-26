"use client"

import { AnimatePresence, motion } from "framer-motion"
import { HelperMessage, Label } from "@/components/zaturno/field"
import { ScrollEdgeFades } from "@/components/crm/scroll-edge-fades"
import { useScrollEdges } from "@/hooks/useScrollEdges"
import type { PublicFieldDef } from "@/lib/integrations/catalog"
import { cn } from "@/lib/zaturno/utils"

interface SegmentedFieldProps {
    field: PublicFieldDef
    value: string
    onChange: (value: string) => void
    disabled?: boolean
}

/**
 * Campo `segmented`: opções em botões lado a lado (grupo de rádio acessível). O destaque da
 * opção ativa entra com fade/escala — sem `layoutId`, que já deixou esta página em branco. Rótulos que não cabem
 * (celular) rolam na horizontal dentro do campo, com degradê nas bordas, sem quebrar dentro da caixa.
 */
export function SegmentedField({ field, value, onChange, disabled }: SegmentedFieldProps) {
    const labelId = `field-${field.key}-label`
    const current = value || String(field.defaultValue ?? "")
    const { ref, edges } = useScrollEdges(current, '[aria-checked="true"]', true)

    return (
        <div className="flex flex-col gap-050">
            <Label id={labelId} isRequired={field.required}>
                {field.label}
            </Label>
            <div className="relative min-w-0">
                <div ref={ref} role="radiogroup" aria-labelledby={labelId} className="inline-flex h-9 w-full overflow-x-auto overscroll-x-contain rounded-md border border-input bg-neutral p-1">
                    {(field.options ?? []).map((option) => {
                        const selected = option.value === current
                        return (
                            <button
                                key={option.value}
                                type="button"
                                role="radio"
                                aria-checked={selected}
                                disabled={disabled}
                                onClick={() => !selected && onChange(option.value)}
                                className={cn(
                                    "relative min-w-max flex-1 whitespace-nowrap rounded-sm px-3 text-sm font-medium transition-colors",
                                    "focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-focused disabled:cursor-not-allowed disabled:opacity-50",
                                    selected ? "text-default" : "text-subtle hover:text-default",
                                )}
                            >
                                <AnimatePresence initial={false}>
                                    {selected && (
                                        <motion.span
                                            key="active"
                                            aria-hidden
                                            className="absolute inset-0 rounded-sm bg-surface-raised shadow-sm"
                                            initial={{ opacity: 0, scale: 0.94 }}
                                            animate={{ opacity: 1, scale: 1 }}
                                            exit={{ opacity: 0, scale: 0.94 }}
                                            transition={{ duration: 0.18, ease: "easeOut" }}
                                        />
                                    )}
                                </AnimatePresence>
                                <span className="relative">{option.label}</span>
                            </button>
                        )
                    })}
                </div>
                <ScrollEdgeFades edges={edges} className="data-[edge=start]:rounded-l-md data-[edge=end]:rounded-r-md" />
            </div>
            {field.description && <HelperMessage>{field.description}</HelperMessage>}
        </div>
    )
}
