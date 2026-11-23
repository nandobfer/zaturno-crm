"use client"

import { AnimatePresence, motion } from "framer-motion"
import { FileText, MessageCircle, Phone } from "lucide-react"
import { Skeleton } from "@/components/ui/skeleton"
import { Tabs, TabsContent, TabsTrigger } from "@/components/ui/tabs"
import { ErrorState } from "@/components/feedback/ErrorState"
import { apiErrorMessage } from "@/lib/api"
import { tabMotionProps } from "@/features/cadastros/motion/tab-motion"
import { usePermissions } from "@/features/users/hooks/usePermissions"
import { useCompanySlug } from "@/features/companies/hooks/useCompanySlug"
import { useTabRoute } from "@/features/layout/tabs/useTabRoute"
import { settingsPath, type WhatsAppSettingsTab as WhatsAppTab } from "../../tabs"
import { useWhatsAppNumber, useWhatsAppNumberRealtime } from "../../hooks/useWhatsAppSettings"
import { CompanyNumberTab } from "./number/CompanyNumberTab"
import { numberTitle } from "./number/number-format"
import { NUMBER_TAB_CLASS_NAME } from "./number-tabs"
import { TemplatesTab } from "./templates/TemplatesTab"

/**
 * Aba WhatsApp: um card com as abas "Número da empresa" (o número único da empresa na Meta e a confirmação de
 * leitura) e "Templates" (da WABA desse número, só com número cadastrado). Cada uma no caminho
 * (`/{empresa}/configuracoes/whatsapp/numero|templates`, ZC-27); o endereço antigo `?aba=templates` redireciona.
 */
export function WhatsAppSettingsTab({ secao }: { secao: string | null }) {
    const { can } = usePermissions()
    const slug = useCompanySlug()
    const { data: number, isLoading, isError, error, refetch } = useWhatsAppNumber()
    useWhatsAppNumberRealtime()
    const visible: WhatsAppTab[] | null = isLoading || number === undefined ? null : number ? ["numero", "templates"] : ["numero"]
    const { active: tab, go } = useTabRoute<WhatsAppTab>(settingsPath(slug, "whatsapp"), visible, secao, { legacyParam: "aba" })

    if (isLoading || (!isError && number !== undefined && !tab)) {
        return (
            <div className="space-y-3 rounded-md border bg-card p-4" aria-busy="true">
                <Skeleton className="h-8 w-full" />
                <Skeleton className="h-16 w-full" />
                <Skeleton className="h-16 w-full" />
            </div>
        )
    }
    if (isError || number === undefined) {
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
                <p className="truncate text-xs text-muted-foreground">{number ? `Em uso: ${numberTitle(number)}` : "Nenhum número cadastrado"}</p>
            </div>
            <Tabs value={tab} onValueChange={(value) => go(value as WhatsAppTab)}>
                <div role="tablist" aria-label="WhatsApp da empresa" className="flex w-full gap-1 rounded-lg bg-muted p-1">
                    <TabsTrigger value="numero" className={NUMBER_TAB_CLASS_NAME}>
                        <Phone className="h-3.5 w-3.5" aria-hidden /> Número da empresa
                    </TabsTrigger>
                    {number && (
                        <TabsTrigger value="templates" className={NUMBER_TAB_CLASS_NAME}>
                            <FileText className="h-3.5 w-3.5" aria-hidden /> Templates
                        </TabsTrigger>
                    )}
                </div>
                <AnimatePresence mode="wait" initial={false}>
                    <TabsContent value={tab} className="mt-3" key={tab}>
                        <motion.div {...tabMotionProps}>
                            {tab === "numero" ? <CompanyNumberTab number={number} canEdit={can("settings.whatsapp.edit")} /> : <TemplatesTab />}
                        </motion.div>
                    </TabsContent>
                </AnimatePresence>
            </Tabs>
        </section>
    )
}
