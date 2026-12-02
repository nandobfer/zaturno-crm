"use client"

import { AnimatePresence, motion } from "framer-motion"
import { Card } from "@/components/zaturno/card"
import { Skeleton } from "@/components/zaturno/skeleton"
import { Tabs } from "@/components/zaturno/tabs"
import { ErrorState } from "@/components/feedback/ErrorState"
import { PageHeader } from "@/features/layout/components/PageHeader"
import { PAGE_TITLES } from "@/features/layout/page-titles"
import { useUrlTab } from "@/features/integrations/components/tabs/useUrlTab"
import { PROFILE_SCREEN_TABS, profilePath, type ProfileTab } from "../../profile-tabs"
import { useCurrentUser } from "../../hooks/useCurrentUser"
import { ProfileGeneralTab } from "./ProfileGeneralTab"
import { ProfileSecurityTab } from "./ProfileSecurityTab"
import { ProfileMcpTab } from "./ProfileMcpTab"
import { usePermissions } from "../../hooks/usePermissions"

const ALL_TABS: readonly ProfileTab[] = PROFILE_SCREEN_TABS.map((tab) => tab.id)
const TAB_ITEMS = [
    { value: "dados", label: "Dados gerais", icon: "user" as const },
    { value: "seguranca", label: "Segurança", icon: "shield-check" as const },
    { value: "mcp", label: "Acesso por agentes (MCP)", icon: "plug" as const },
] satisfies Array<{ value: ProfileTab; label: string; icon: string }>
const BASE_TABS: readonly ProfileTab[] = ["dados", "seguranca"]
const MCP_TABS: readonly ProfileTab[] = ALL_TABS

function TabPanel({ tab, me }: { tab: ProfileTab; me: Parameters<typeof ProfileGeneralTab>[0]["me"] }) {
    if (tab === "mcp") return <ProfileMcpTab />
    if (tab === "seguranca") return <ProfileSecurityTab me={me} />
    return <ProfileGeneralTab me={me} />
}

/**
 * "Meu perfil" (#298): Dados gerais (foto, nome, celular), Segurança (em desenvolvimento) e, com
 * `profile.api_token.view`, Acesso por agentes (MCP, ZC-19). Cada aba no caminho (`/perfil/mcp`, ZC-27; a base e o
 * endereço antigo `?aba=mcp` redirecionam); sem a permissão a aba não existe e cai em Dados gerais.
 */
export function ProfileView() {
    const { data: me, isLoading, isError, refetch } = useCurrentUser()
    const { can } = usePermissions()
    const showMcp = can("profile.api_token.view")
    const tabs = showMcp ? MCP_TABS : BASE_TABS
    const items = TAB_ITEMS.filter((item) => tabs.includes(item.value))
    const { tab: urlTab, requestTab } = useUrlTab<ProfileTab>(profilePath(), tabs, "dados", false, () => undefined)
    const tab: ProfileTab = tabs.includes(urlTab) ? urlTab : "dados"

    return (
        <div className="space-y-300">
            <PageHeader title={PAGE_TITLES.profile} description="Gerencie seus dados" />
            {isLoading ? (
                <Skeleton shape="rect" height="24rem" />
            ) : isError || !me ? (
                <ErrorState title="Não foi possível carregar o seu perfil" onRetry={() => void refetch()} />
            ) : (
                <Card padding="lg">
                    <Tabs label="Seções do perfil" items={items} value={tab} onValueChange={(value) => requestTab(value as ProfileTab)}>
                        <AnimatePresence mode="wait" initial={false}>
                            <motion.div
                                key={tab}
                                role="tabpanel"
                                aria-label={TAB_ITEMS.find((item) => item.value === tab)?.label}
                                initial={{ opacity: 0, y: 4 }}
                                animate={{ opacity: 1, y: 0 }}
                                exit={{ opacity: 0, y: -4 }}
                                transition={{ duration: 0.18 }}
                                className="pt-300"
                            >
                                <TabPanel tab={tab} me={me} />
                            </motion.div>
                        </AnimatePresence>
                    </Tabs>
                </Card>
            )}
        </div>
    )
}
