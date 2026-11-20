"use client"

import type { ReactNode } from "react"
import { AnimatePresence, motion } from "framer-motion"
import { Info, Undo2 } from "lucide-react"
import { Button } from "@/components/zaturno/button"
import { Card } from "@/components/zaturno/card"
import { ToggleCard } from "@/components/crm/toggle-card"
import type { AiFeatureAvailability } from "../types"

const noticeMotion = { initial: { opacity: 0, height: 0 }, animate: { opacity: 1, height: "auto" }, exit: { opacity: 0, height: 0 }, transition: { duration: 0.2 } }

interface FeatureFormShellProps {
    id: string
    label: string
    description: string
    enabled: boolean
    onEnabledChange: (enabled: boolean) => void
    availability: AiFeatureAvailability
    dirty: boolean
    isDefault: boolean
    pending: boolean
    readOnly: boolean
    onUndo: () => void
    onSave: () => void
    children: ReactNode
}

/** Moldura de um uso de IA: liga/desliga com a disponibilidade, os cards do uso e o rodapé. */
export function FeatureFormShell({ id, label, description, enabled, onEnabledChange, availability, dirty, isDefault, pending, readOnly, onUndo, onSave, children }: FeatureFormShellProps) {
    return (
        <>
            <Card>
                <div className="space-y-3">
                    <ToggleCard id={id} label={label} description={description} checked={enabled} onCheckedChange={onEnabledChange} disabled={readOnly} onLabel="Ligado" offLabel="Desligado" />
                    <AnimatePresence initial={false}>
                        {/* Disponível com motivo = o principal está indisponível e o provedor de reserva assume. */}
                        {!dirty && availability.reason && (enabled || !availability.available) && (
                            <motion.p key="availability" {...noticeMotion} className="flex items-start gap-2 overflow-hidden text-xs text-muted-foreground">
                                <Info className="mt-0.5 h-3.5 w-3.5 shrink-0" aria-hidden /> {availability.reason}
                            </motion.p>
                        )}
                    </AnimatePresence>
                </div>
            </Card>
            {children}
            {!readOnly && (
                <div className="flex flex-wrap justify-end gap-2 border-t pt-6">
                    <Button disabled={!dirty || pending} onClick={onUndo}>
                        <Undo2 className="size-4" aria-hidden /> Desfazer
                    </Button>
                    <Button appearance="primary" iconBefore="save" disabled={!dirty && !isDefault} isLoading={pending} onClick={onSave}>
                        Salvar
                    </Button>
                </div>
            )}
        </>
    )
}
