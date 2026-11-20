"use client"

import type { ReactNode } from "react"
import type { LucideIcon } from "lucide-react"
import { AnimatePresence, motion } from "framer-motion"
import { UnsavedChangesDialog } from "@/components/feedback/UnsavedChangesDialog"
import { tabMotionProps } from "@/features/cadastros/motion/tab-motion"
import { Tabs, TabsPanel } from "@/components/zaturno/tabs"

export interface IntegrationTabDef<T extends string> {
    id: T
    label: string
    icon: LucideIcon
}

interface IntegrationTabsProps<T extends string> {
    tabs: readonly IntegrationTabDef<T>[]
    active: T
    onSelect: (tab: T) => void
    /** Aba pedida enquanto há alterações não salvas (abre a confirmação). */
    pendingTab: T | null
    onConfirmDiscard: () => void
    onCancelDiscard: () => void
    /** Rótulo acessível da lista de abas e prefixo dos ids. */
    label: string
    idPrefix: string
    children: ReactNode
}

/**
 * Abas de uma página de integração (Inteligência artificial, provedores de IA, Storage S3) com troca
 * animada e confirmação de descarte quando a aba atual tem alterações não salvas.
 */
export function IntegrationTabs<T extends string>({ tabs, active, onSelect, pendingTab, onConfirmDiscard, onCancelDiscard, label, idPrefix, children }: IntegrationTabsProps<T>) {
    return (
        <>
            {/* manual: setas só movem o foco; trocar de aba (que pode pedir confirmação de descarte) é com Enter/Espaço ou clique. */}
            <Tabs
                label={label}
                items={tabs.map(({ id, label: tabLabel, icon }) => ({ value: id, label: tabLabel, icon }))}
                value={active}
                onValueChange={(tab) => onSelect(tab as T)}
                activationMode="manual"
                className="gap-6"
            >
                <AnimatePresence mode="wait" initial={false}>
                    <TabsPanel key={active} value={active} forceMount asChild>
                        <motion.div {...tabMotionProps} id={`${idPrefix}-panel-${active}`} className="flex min-w-0 flex-col gap-6">
                            {children}
                        </motion.div>
                    </TabsPanel>
                </AnimatePresence>
            </Tabs>

            <UnsavedChangesDialog open={pendingTab !== null} onContinue={onCancelDiscard} onDiscard={onConfirmDiscard} />
        </>
    )
}
