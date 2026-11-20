"use client"

import { AnimatePresence, motion } from "framer-motion"
import { Card } from "@/components/zaturno/card"
import { Skeleton } from "@/components/zaturno/skeleton"
import { Tabs } from "@/components/zaturno/tabs"
import { ErrorState } from "@/components/feedback/ErrorState"
import { PageHeader } from "@/features/layout/components/PageHeader"
import { PAGE_TITLES } from "@/features/layout/page-titles"
import { useUrlTab } from "@/features/integrations/components/tabs/useUrlTab"
import { useCurrentUser } from "../../hooks/useCurrentUser"
import { ProfileGeneralTab } from "./ProfileGeneralTab"
import { ProfileSecurityTab } from "./ProfileSecurityTab"

const TABS = ["dados", "seguranca"] as const
type ProfileTab = (typeof TABS)[number]
const TAB_ITEMS = [
    { value: "dados", label: "Dados gerais", icon: "user" as const },
    { value: "seguranca", label: "Segurança", icon: "shield-check" as const },
]

/**
 * "Meu perfil" (#298): Dados gerais (foto, nome, celular) e Segurança (em desenvolvimento). A aba fica na URL
 * (`?aba=seguranca`, a padrão é omitida).
 */
export function ProfileView() {
    const { data: me, isLoading, isError, refetch } = useCurrentUser()
    const { tab, requestTab } = useUrlTab<ProfileTab>(TABS, "dados", false, () => undefined)

    return (
        <div className="space-y-300">
            <PageHeader title={PAGE_TITLES.profile} description="Gerencie seus dados" />
            {isLoading ? (
                <Skeleton shape="rect" height="24rem" />
            ) : isError || !me ? (
                <ErrorState title="Não foi possível carregar o seu perfil" onRetry={() => void refetch()} />
            ) : (
                <Card padding="lg">
                    <Tabs label="Seções do perfil" items={TAB_ITEMS} value={tab} onValueChange={(value) => requestTab(value as ProfileTab)}>
                        <AnimatePresence mode="wait" initial={false}>
                            <motion.div
                                key={tab}
                                role="tabpanel"
                                aria-label={tab === "dados" ? "Dados gerais" : "Segurança"}
                                initial={{ opacity: 0, y: 4 }}
                                animate={{ opacity: 1, y: 0 }}
                                exit={{ opacity: 0, y: -4 }}
                                transition={{ duration: 0.18 }}
                                className="pt-300"
                            >
                                {tab === "dados" ? <ProfileGeneralTab me={me} /> : <ProfileSecurityTab />}
                            </motion.div>
                        </AnimatePresence>
                    </Tabs>
                </Card>
            )}
        </div>
    )
}
