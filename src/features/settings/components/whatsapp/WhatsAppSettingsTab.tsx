"use client"

import { AnimatePresence, motion } from "framer-motion"
import { FileText, MessageCircle, Phone, Wallet } from "lucide-react"
import { Skeleton } from "@/components/ui/skeleton"
import { Tabs, TabsContent, TabsTrigger } from "@/components/ui/tabs"
import { ErrorState } from "@/components/feedback/ErrorState"
import { apiErrorMessage } from "@/lib/api"
import { tabMotionProps } from "@/features/cadastros/motion/tab-motion"
import { urlFilterCodecs, useUrlFilters, type UrlFilterSchema } from "@/features/cadastros/hooks/useUrlFilters"
import { usePermissions } from "@/features/users/hooks/usePermissions"
import { useCompanySlug } from "@/features/companies/hooks/useCompanySlug"
import { useTabRoute } from "@/features/layout/tabs/useTabRoute"
import { WhatsAppNumberPicker } from "@/features/whatsapp/numbers/components/WhatsAppNumberPicker"
import type { WhatsAppNumberDto } from "@/features/whatsapp/numbers/types"
import { settingsPath, type WhatsAppSettingsTab as WhatsAppTab } from "../../tabs"
import { useWhatsAppNumberRealtime, useWhatsAppNumbers } from "../../hooks/useWhatsAppSettings"
import { CompanyNumbersTab } from "./number/CompanyNumbersTab"
import { NUMBER_TAB_CLASS_NAME } from "./number-tabs"
import { TemplatesTab } from "./templates/TemplatesTab"
import { WhatsAppCostsTab } from "./costs/WhatsAppCostsTab"

interface NumberFilter {
    numero: string
}
const NUMBER_DEFAULTS: NumberFilter = { numero: "" }
const NUMBER_SCHEMA: UrlFilterSchema<NumberFilter> = { numero: urlFilterCodecs.string() }

/** Subtítulo do card: quantos números estão ativos. */
export function activeNumbersLabel(numbers: readonly Pick<WhatsAppNumberDto, "ativo">[]): string {
    if (!numbers.length) return "Nenhum número cadastrado"
    const active = numbers.filter((number) => number.ativo).length
    return active === 1 ? "1 número ativo" : `${active} números ativos`
}

/**
 * Aba WhatsApp (ZC-37): um card com as abas "Números da empresa" (todos os números, com o interruptor "Ativo") e
 * "Templates" (da WABA do número escolhido em `?numero=`, padrão o primeiro ativo, omitido; só com número ativo). Cada
 * aba no caminho (`/{empresa}/configuracoes/whatsapp/numeros|templates`); o antigo `/numero` cai em "Números da empresa".
 */
export function WhatsAppSettingsTab() {
    const { can } = usePermissions()
    const slug = useCompanySlug()
    const { data: numbers, isLoading, isError, error, refetch } = useWhatsAppNumbers()
    useWhatsAppNumberRealtime()
    const active = (numbers ?? []).filter((number) => number.ativo)
    // Custos (ZC-45): com número cadastrado (ativo ou não) e a chave de custos.
    const showCosts = Boolean(numbers?.length) && can("settings.whatsapp.costs.view")
    const visible: WhatsAppTab[] | null =
        isLoading || numbers === undefined ? null : (["numeros", ...(active.length ? ["templates"] : []), ...(showCosts ? ["custos"] : [])] as WhatsAppTab[])
    const { active: tab, go } = useTabRoute<WhatsAppTab>(settingsPath(slug, "whatsapp"), visible, { legacyParam: "aba" })
    const [filter, setFilter] = useUrlFilters(NUMBER_DEFAULTS, NUMBER_SCHEMA)
    const templatesNumber = active.find((number) => number.id === filter.numero) ?? active[0] ?? null

    if (isLoading || (!isError && numbers !== undefined && !tab)) {
        return (
            <div className="space-y-3 rounded-md border bg-card p-4" aria-busy="true">
                <Skeleton className="h-8 w-full" />
                <Skeleton className="h-16 w-full" />
                <Skeleton className="h-16 w-full" />
            </div>
        )
    }
    if (isError || numbers === undefined) {
        return (
            <div className="rounded-md border bg-card">
                <ErrorState
                    title="Não foi possível carregar o WhatsApp da empresa"
                    description={apiErrorMessage(error, "Verifique a conexão e tente novamente.")}
                    onRetry={() => void refetch()}
                />
            </div>
        )
    }

    if (!tab) return null

    return (
        <section className="space-y-3 rounded-md border bg-card p-4">
            <div className="min-w-0">
                <h2 className="flex items-center gap-2 text-sm font-semibold">
                    <MessageCircle className="h-4 w-4 text-primary" aria-hidden /> WhatsApp da empresa
                </h2>
                <p className="truncate text-xs text-muted-foreground">{activeNumbersLabel(numbers)}</p>
            </div>
            <Tabs value={tab} onValueChange={(value) => go(value as WhatsAppTab)}>
                <div role="tablist" aria-label="WhatsApp da empresa" className="flex w-full gap-1 rounded-lg bg-muted p-1">
                    <TabsTrigger value="numeros" className={NUMBER_TAB_CLASS_NAME}>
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
                            {tab === "numeros" ? (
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
        </section>
    )
}
