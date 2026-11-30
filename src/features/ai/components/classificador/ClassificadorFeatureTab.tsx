"use client"

import { useCallback, useState } from "react"
import { useGuardedTab, useTabRoute } from "@/features/layout/tabs/useTabRoute"
import { AI_PATH } from "../../constants"
import { AnimatePresence, motion } from "framer-motion"
import { Link2, MessageSquareText, SlidersHorizontal } from "lucide-react"
import { Tabs, TabsPanel } from "@/components/zaturno/tabs"
import { tabMotionProps } from "@/features/cadastros/motion/tab-motion"
import { UnsavedChangesDialog } from "@/components/feedback/UnsavedChangesDialog"
import { CLASSIFICADOR_AI_FEATURES, CLASSIFICADOR_FEATURE_COPY, type ClassificadorAiFeatureId } from "../../constants"
import { ClassificadorFeatureForm } from "./ClassificadorFeatureForm"
import { ClassificadorGlobalCard } from "./ClassificadorGlobalCard"

const ICONS: Record<ClassificadorAiFeatureId, typeof Link2> = {
    "classificador-explanation": MessageSquareText,
    "classificador-weights": SlidersHorizontal,
    "classificador-affinities": Link2,
}

/**
 * Aba "Agente Classificador" da IA: o interruptor GLOBAL do agente no topo e uma sub-aba por subagente (Explicação, Pesos e cortes, Produtos
 * afins), no mesmo desenho das abas de Configurações da empresa; cada uma com provedor e modelo próprios.
 */
export function ClassificadorFeatureTab({ onDirtyChange, readOnly }: { onDirtyChange: (dirty: boolean) => void; readOnly: boolean }) {
    // Cada subagente no caminho (`/administracao/integracoes/ia/agente-classificador/pesos`, ZC-27).
    const route = useTabRoute<ClassificadorAiFeatureId>(`${AI_PATH}/agente-classificador`, CLASSIFICADOR_AI_FEATURES)
    const sub: ClassificadorAiFeatureId = route.active ?? "classificador-explanation"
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
            <ClassificadorGlobalCard readOnly={readOnly} />
            <Tabs
                label="Subagentes do Agente Classificador"
                items={CLASSIFICADOR_AI_FEATURES.map((feature) => ({ value: feature, label: CLASSIFICADOR_FEATURE_COPY[feature].label, icon: ICONS[feature] }))}
                value={sub}
                onValueChange={(value) => select(value as ClassificadorAiFeatureId)}
                activationMode="manual"
                className="gap-4"
            >
                <AnimatePresence mode="wait" initial={false}>
                    <TabsPanel key={sub} value={sub} forceMount asChild>
                        <motion.div {...tabMotionProps}>
                            <ClassificadorFeatureForm feature={sub} onDirtyChange={change} readOnly={readOnly} />
                        </motion.div>
                    </TabsPanel>
                </AnimatePresence>
            </Tabs>
            <UnsavedChangesDialog open={pendingTab !== null} onContinue={cancelDiscard} onDiscard={confirmDiscard} />
        </div>
    )
}
