"use client"

import { AnimatePresence, motion } from "framer-motion"
import { Card } from "@/components/zaturno/card"
import { Skeleton } from "@/components/zaturno/skeleton"
import { ErrorState } from "@/components/feedback/ErrorState"
import { apiErrorMessage } from "@/lib/api"
import { PLATFORM_ASSET_INFO, PLATFORM_ASSETS } from "@/lib/platform-theme/assets"
import { usePermissions } from "@/features/users/hooks/usePermissions"
import { usePlatformThemeSettings } from "@/features/platform-theme/hooks/usePlatformThemeSettings"
import { cardMotion } from "@nandobfer/integracoes/react"
import { ThemeAssetField } from "./ThemeAssetField"
import { ThemeColorForm } from "./ThemeColorForm"

/**
 * Integração Tema (ZC-3): a cor primária da plataforma (todas as outras cores saem dela) e os logos e ícones.
 * Vale na entrada, no hub, na administração e nas empresas sem cor própria; o salvo aparece para todos na hora.
 */
export function ThemeSettingsCard() {
    const { can } = usePermissions()
    const allowed = can("integrations.tema.view")
    const canEdit = can("integrations.tema.edit")
    const query = usePlatformThemeSettings(allowed)
    if (!allowed) return null

    const body = (content: (data: NonNullable<typeof query.data>) => React.ReactNode, skeleton: React.ReactNode) => (
        <AnimatePresence mode="wait" initial={false}>
            {query.isLoading ? (
                <motion.div key="loading">{skeleton}</motion.div>
            ) : query.isError || !query.data ? (
                <motion.div key="error">
                    <ErrorState title="Não foi possível carregar o tema" description={apiErrorMessage(query.error, "Tente novamente.")} onRetry={() => void query.refetch()} />
                </motion.div>
            ) : (
                <motion.div key={`ok-${query.data.version}`} initial={{ opacity: 0 }} animate={{ opacity: 1 }} transition={{ duration: 0.18 }}>
                    {content(query.data)}
                </motion.div>
            )}
        </AnimatePresence>
    )

    return (
        <>
            <motion.div {...cardMotion} transition={{ ...cardMotion.transition, delay: 0.05 }}>
                <Card title="Cor da plataforma" description="Uma cor só: o destaque dos dois temas, os neutros e o verde do painel saem dela.">
                    {body(
                        (data) => <ThemeColorForm key={data.version} settings={data} canEdit={canEdit} />,
                        <Skeleton shape="rect" height="16rem" />,
                    )}
                </Card>
            </motion.div>
            <motion.div {...cardMotion} transition={{ ...cardMotion.transition, delay: 0.1 }}>
                <Card title="Logos e ícones" description="Arquivos da marca da plataforma. Sem envio, valem os de fábrica.">
                    {body(
                        (data) => (
                            <div className="grid gap-5 sm:grid-cols-2">
                                {PLATFORM_ASSETS.map((asset) => (
                                    <ThemeAssetField
                                        key={asset}
                                        asset={asset}
                                        value={data.assets[asset]}
                                        fallbackUrl={PLATFORM_ASSET_INFO[PLATFORM_ASSET_INFO[asset].lightOf ?? asset].fallback}
                                        canEdit={canEdit}
                                    />
                                ))}
                            </div>
                        ),
                        <Skeleton shape="rect" height="12rem" />,
                    )}
                </Card>
            </motion.div>
        </>
    )
}
