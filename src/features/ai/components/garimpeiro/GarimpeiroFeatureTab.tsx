"use client"

import { useCallback, useState } from "react"
import { useGuardedTab, useTabRoute } from "@/features/layout/tabs/useTabRoute"
import { AI_PATH } from "../../constants"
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
    // Cada subagente no caminho (`/administracao/integracoes/ai/agente-garimpeiro/pesos`, ZC-27).
    const route = useTabRoute<GarimpeiroAiFeatureId>(`${AI_PATH}/agente-garimpeiro`, GARIMPEIRO_AI_FEATURES)
    const sub: GarimpeiroAiFeatureId = route.active ?? "garimpeiro-explanation"
    const [dirty, setDirty] = useState(false)
    const change = useCallback(
        (value: boolean) => {
            setDirty(value)
            onDirtyChange(value)
        },
        [onDirtyChange],
    )
    const { select, pendingTab, confirmDiscard, cancelDiscard } = useGuardedTab(route, dirty, () => change(false))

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
            <UnsavedChangesDialog open={pendingTab !== null} onContinue={cancelDiscard} onDiscard={confirmDiscard} />
        </div>
    )
}
