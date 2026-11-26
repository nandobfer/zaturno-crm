"use client"

import { AnimatePresence, motion } from "framer-motion"
import { FileText, Phone, Wallet } from "lucide-react"
import { Tabs, TabsContent, TabsTrigger } from "@/components/ui/tabs"
import { tabMotionProps } from "@/features/cadastros/motion/tab-motion"
import { urlFilterCodecs, useUrlFilters, type UrlFilterSchema } from "@/features/cadastros/hooks/useUrlFilters"
import { usePermissions } from "@/features/users/hooks/usePermissions"
import { WhatsAppNumberPicker } from "@/features/whatsapp/numbers/components/WhatsAppNumberPicker"
import type { WhatsAppNumberDto } from "@/features/whatsapp/numbers/types"
import type { WhatsAppSettingsTab as WhatsAppTab } from "../../../tabs"
import { CompanyNumbersTab } from "../number/CompanyNumbersTab"
import { NUMBER_TAB_CLASS_NAME } from "../number-tabs"
import { TemplatesTab } from "../templates/TemplatesTab"
import { WhatsAppCostsTab } from "../costs/WhatsAppCostsTab"

interface NumberFilter {
    numero: string
}
const NUMBER_DEFAULTS: NumberFilter = { numero: "" }
const NUMBER_SCHEMA: UrlFilterSchema<NumberFilter> = { numero: urlFilterCodecs.string() }

export type MetaApiTab = Extract<WhatsAppTab, "meta" | "templates" | "custos">

interface MetaApiPanelProps {
    numbers: WhatsAppNumberDto[]
    tab: MetaApiTab
    showCosts: boolean
    onTabChange: (tab: MetaApiTab) => void
}

/**
 * Aba "Meta API" do WhatsApp (ZC-47: o conteúdo de antes, movido sem mudança de comportamento): "Números da empresa"
 * (todos os números, com o interruptor "Ativo"), "Templates" (da WABA do número escolhido em `?numero=`, padrão o primeiro
 * ativo, omitido; só com número ativo) e "Custos" (ZC-45). Cada sub-aba no caminho (`/whatsapp/meta|templates|custos`).
 */
export function MetaApiPanel({ numbers, tab, showCosts, onTabChange }: MetaApiPanelProps) {
    const { can } = usePermissions()
    const active = numbers.filter((number) => number.ativo)
    const [filter, setFilter] = useUrlFilters(NUMBER_DEFAULTS, NUMBER_SCHEMA)
    const templatesNumber = active.find((number) => number.id === filter.numero) ?? active[0] ?? null

    return (
        <Tabs value={tab} onValueChange={(value) => onTabChange(value as MetaApiTab)}>
            <div role="tablist" aria-label="Meta API" className="flex w-full gap-1 rounded-lg bg-muted p-1">
                <TabsTrigger value="meta" className={NUMBER_TAB_CLASS_NAME}>
                    <Phone className="h-3.5 w-3.5" aria-hidden /> Números da empresa
                </TabsTrigger>
                {active.length > 0 && (
                    <TabsTrigger value="templates" className={NUMBER_TAB_CLASS_NAME}>
                        <FileText className="h-3.5 w-3.5" aria-hidden /> Templates
                    </TabsTrigger>
                )}
                {showCosts && (
                    <TabsTrigger value="custos" className={NUMBER_TAB_CLASS_NAME}>
                        <Wallet className="h-3.5 w-3.5" aria-hidden /> Custos
                    </TabsTrigger>
                )}
            </div>
            <AnimatePresence mode="wait" initial={false}>
                <TabsContent value={tab} className="mt-3" key={tab}>
                    <motion.div {...tabMotionProps} className="space-y-3">
                        {tab === "meta" ? (
                            <CompanyNumbersTab numbers={numbers} canEdit={can("settings.whatsapp.edit")} canSelect={can("settings.whatsapp.select")} />
                        ) : tab === "custos" ? (
                            <WhatsAppCostsTab numbers={numbers} />
                        ) : (
                            <>
                                <WhatsAppNumberPicker
                                    label="Número"
                                    numbers={active}
                                    value={templatesNumber?.id ?? null}
                                    onChange={(numero) => setFilter((current) => ({ ...current, numero: numero === active[0]?.id ? "" : numero }))}
                                />
                                <AnimatePresence mode="wait" initial={false}>
                                    <motion.div key={templatesNumber?.id ?? "nenhum"} {...tabMotionProps}>
                                        <TemplatesTab numberId={templatesNumber?.id ?? null} />
                                    </motion.div>
                                </AnimatePresence>
                            </>
                        )}
                    </motion.div>
                </TabsContent>
            </AnimatePresence>
        </Tabs>
    )
}
