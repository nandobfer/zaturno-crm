"use client"

import { AnimatePresence, motion } from "framer-motion"
import { Tabs, TabsPanel } from "@/components/zaturno/tabs"
import { useFormTabErrors } from "@/components/crm/form-tab-errors"
import { useErrorFocus } from "@/hooks/useErrorFocus"
import { useTabRoute } from "@/features/layout/tabs/useTabRoute"
import { tabMotionProps } from "@/features/cadastros/motion/tab-motion"
import { LandingTabFields } from "./LandingTabFields"
import { LANDING_PATH, LANDING_TABS, landingErrorTabs, type LandingFormApi, type LandingTab } from "./landing-form"

/**
 * Campos do rascunho da página de apresentação, injetados no card do módulo `/landing` da biblioteca (ZC-76): cada
 * parte da página numa aba com caminho próprio (`/administracao/integracoes/landing/rodape`, ZC-27), com o ponto
 * vermelho nas abas com erro e o foco no primeiro campo inválido ao tentar publicar.
 */
export function LandingDraftFields({ form, disabled }: { form: LandingFormApi; disabled: boolean }) {
    const { errors, submitCount } = form.formState
    const tabRoute = useTabRoute<LandingTab>(LANDING_PATH, LANDING_TABS.map((item) => item.value), { legacyParam: "aba" })
    const tab: LandingTab = tabRoute.active ?? "secoes"
    const { ref, focusError } = useErrorFocus<HTMLDivElement>()
    const tabsWithErrors = useFormTabErrors({ errors, submitCount, tabsWithErrors: landingErrorTabs, activeTab: tab, setActiveTab: tabRoute.go, focusError })

    return (
        <div ref={ref}>
            <Tabs label="Partes da página" items={LANDING_TABS.map((item) => ({ ...item, hasError: tabsWithErrors.has(item.value) }))} value={tab} onValueChange={(value) => tabRoute.go(value as LandingTab)}>
                <div className="pt-300">
                    <AnimatePresence mode="wait" initial={false}>
                        <TabsPanel value={tab} key={tab} forceMount>
                            <motion.div {...tabMotionProps}>
                                <LandingTabFields form={form} tab={tab} disabled={disabled} />
                            </motion.div>
                        </TabsPanel>
                    </AnimatePresence>
                </div>
            </Tabs>
        </div>
    )
}
