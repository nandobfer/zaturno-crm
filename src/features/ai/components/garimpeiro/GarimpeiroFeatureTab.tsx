"use client"

import { useCallback, useState } from "react"
import { AnimatePresence, motion } from "framer-motion"
import { Link2, MessageSquareText, SlidersHorizontal } from "lucide-react"
import { Tabs, TabsPanel } from "@/components/zaturno/tabs"
import { tabMotionProps } from "@/features/cadastros/motion/tab-motion"
import { UnsavedChangesDialog } from "@/components/feedback/UnsavedChangesDialog"
import { GARIMPEIRO_AI_FEATURES, type GarimpeiroAiFeatureId } from "../../constants"
import { GarimpeiroFeatureForm, GARIMPEIRO_FEATURE_COPY } from "./GarimpeiroFeatureForm"
import { GarimpeiroGlobalCard } from "./GarimpeiroGlobalCard"

const ICONS: Record<GarimpeiroAiFeatureId, typeof Link2> = {
    "garimpeiro-explanation": MessageSquareText,
    "garimpeiro-weights": SlidersHorizontal,
    "garimpeiro-affinities": Link2,
}

/**
 * Aba "Agente Garimpeiro" da IA: o interruptor GLOBAL do agente no topo e uma sub-aba por subagente (Explicação, Pesos e cortes, Produtos
 * afins), no mesmo desenho das abas de Configurações da empresa; cada uma com provedor e modelo próprios.
 */
export function GarimpeiroFeatureTab({ onDirtyChange, readOnly }: { onDirtyChange: (dirty: boolean) => void; readOnly: boolean }) {
    const [sub, setSub] = useState<GarimpeiroAiFeatureId>("garimpeiro-explanation")
    const [pending, setPending] = useState<GarimpeiroAiFeatureId | null>(null)
    const [dirty, setDirty] = useState(false)
    const change = useCallback(
        (value: boolean) => {
            setDirty(value)
            onDirtyChange(value)
        },
        [onDirtyChange],
    )
    const select = (next: GarimpeiroAiFeatureId) => {
        if (next === sub) return
        if (dirty) setPending(next)
        else setSub(next)
    }

    return (
        <div className="space-y-4">
            <GarimpeiroGlobalCard readOnly={readOnly} />
            <Tabs
                label="Subagentes do Agente Garimpeiro"
                items={GARIMPEIRO_AI_FEATURES.map((feature) => ({ value: feature, label: GARIMPEIRO_FEATURE_COPY[feature].label, icon: ICONS[feature] }))}
                value={sub}
                onValueChange={(value) => select(value as GarimpeiroAiFeatureId)}
                activationMode="manual"
                className="gap-4"
            >
                <AnimatePresence mode="wait" initial={false}>
                    <TabsPanel key={sub} value={sub} forceMount asChild>
                        <motion.div {...tabMotionProps}>
                            <GarimpeiroFeatureForm feature={sub} onDirtyChange={change} readOnly={readOnly} />
                        </motion.div>
                    </TabsPanel>
                </AnimatePresence>
            </Tabs>
            <UnsavedChangesDialog
                open={pending !== null}
                onContinue={() => setPending(null)}
                onDiscard={() => {
                    if (pending) setSub(pending)
                    setPending(null)
                    change(false)
                }}
            />
        </div>
    )
}
