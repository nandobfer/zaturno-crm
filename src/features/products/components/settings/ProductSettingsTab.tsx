"use client"

import { AnimatePresence, motion } from "framer-motion"
import { CreditCard, TextCursorInput } from "lucide-react"
import { Tabs, TabsPanel } from "@/components/zaturno/tabs"
import { usePermissions } from "@/features/users/hooks/usePermissions"
import { tabMotionProps } from "@/features/cadastros/motion/tab-motion"
import { useCompanySlug } from "@/features/companies/hooks/useCompanySlug"
import { useTabRoute } from "@/features/layout/tabs/useTabRoute"
import { settingsPath, type ProductSettingsSubTab as ProductTab } from "@/features/settings/tabs"
import { PaymentConditionsSection } from "./PaymentConditionsSection"
import { ProductAttributesSection } from "./ProductAttributesSection"

const TABS: readonly ProductTab[] = ["condicoes", "campos"]

/**
 * Aba "Produtos" das Configurações: condições de pagamento (colunas de preço) e campos
 * personalizados do produto, cada uma no caminho (`/{empresa}/configuracoes/produtos/condicoes|campos`, ZC-27).
 * Alterar com `settings.products.manage`; só ver com `.view`.
 */
export function ProductSettingsTab({ secao }: { secao: string | null }) {
    const { can } = usePermissions()
    const canManage = can("settings.products.manage")
    const slug = useCompanySlug()
    const { active: tab, go } = useTabRoute<ProductTab>(settingsPath(slug, "produtos"), TABS, secao)
    if (!tab) return null

    return (
        <Tabs
            label="Produtos"
            items={[
                { value: "condicoes", label: "Condições de pagamento", icon: CreditCard },
                { value: "campos", label: "Atributos do produto", icon: TextCursorInput },
            ]}
            value={tab}
            onValueChange={(value) => go(value as ProductTab)}
        >
            <AnimatePresence mode="wait" initial={false}>
                <TabsPanel value={tab} className="mt-4" key={tab} forceMount>
                    <motion.div {...tabMotionProps} className="space-y-4">
                        {tab === "condicoes" ? <PaymentConditionsSection canManage={canManage} /> : <ProductAttributesSection canManage={canManage} />}
                    </motion.div>
                </TabsPanel>
            </AnimatePresence>
        </Tabs>
    )
}
