"use client"

import { useState } from "react"
import { AnimatePresence, motion } from "framer-motion"
import { Megaphone } from "lucide-react"
import { listItem } from "@/components/motion/presets"
import { ErrorState } from "@/components/feedback/ErrorState"
import { Alert } from "@/components/zaturno/alert"
import { Button } from "@/components/zaturno/button"
import { Card } from "@/components/zaturno/card"
import { EmptyState } from "@/components/zaturno/empty-state"
import { Skeleton } from "@/components/zaturno/skeleton"
import { apiErrorMessage } from "@/lib/api"
import { guideTarget } from "@/features/guides/catalog/targets"
import { usePermissions } from "@/features/users/hooks/usePermissions"
import { META_SHARING_NOTICE } from "../../conversions/destinations/meta-whatsapp/constants"
import type { MetaConnectionDto } from "../../conversions/destinations/meta-whatsapp/types"
import { useMetaConnections } from "../../hooks/useMetaWhatsApp"
import { MetaConnectionCard } from "./MetaConnectionCard"
import { MetaConnectionDialog } from "./MetaConnectionDialog"
import { MetaDiagnosticsDialog } from "./MetaDiagnosticsDialog"
import { MetaModeDialog } from "./MetaModeDialog"
import { MetaReconnectDialog } from "./MetaReconnectDialog"
import { MetaTestDialog } from "./MetaTestDialog"

export type MetaConnectionAction = "edit" | "reconnect" | "test" | "mode" | "diagnostics"

/** Configurações › Marketing › Meta Ads — WhatsApp (ZC-100): devolve à Meta os resultados dos anúncios que abrem conversa. */
export function MetaWhatsAppTab() {
    const connections = useMetaConnections()
    const { can } = usePermissions()
    const [creating, setCreating] = useState(false)
    const [opened, setOpened] = useState<{ action: MetaConnectionAction; connection: MetaConnectionDto } | null>(null)
    const canConfigure = can("marketing.configure")
    const close = () => setOpened(null)

    if (connections.isLoading) {
        return (
            <div className="space-y-3" aria-busy="true">
                <Skeleton shape="rect" height="3rem" />
                <Skeleton shape="rect" height="12rem" />
            </div>
        )
    }
    if (connections.isError || !connections.data) return <ErrorState title="Não foi possível carregar os vínculos" description={apiErrorMessage(connections.error, "Tente novamente.")} onRetry={() => void connections.refetch()} />
    const items = connections.data
    const create = (
        <Button type="button" appearance="primary" iconBefore="plus" onClick={() => setCreating(true)} {...guideTarget("marketing.meta-novo")}>
            Novo vínculo
        </Button>
    )
    return (
        <div className="space-y-4">
            <Alert appearance="information">{META_SHARING_NOTICE}</Alert>
            <Card
                icon={<Megaphone />}
                title="Vínculos"
                description="Informam à Meta quais anúncios de WhatsApp geraram leads qualificados e vendas. Todo vínculo começa em simulação."
                actions={canConfigure && items.length > 0 ? create : undefined}
                {...guideTarget("marketing.meta-vinculos")}
            >
                {items.length === 0 ? (
                    <EmptyState icon="megaphone" title="Nenhum vínculo cadastrado" description={canConfigure ? "Tenha em mãos a conta de anúncios, o conjunto de dados e um token com permissão de eventos." : "Quem configura o Marketing da empresa pode cadastrar o vínculo."} action={canConfigure ? create : undefined} />
                ) : (
                    <ul className="space-y-3" aria-label="Vínculos com a Meta">
                        <AnimatePresence mode="popLayout" initial={false}>
                            {items.map((connection) => (
                                <motion.li key={connection.id} variants={listItem} initial="hidden" animate="visible" exit="exit">
                                    <MetaConnectionCard connection={connection} onAction={(action) => setOpened({ action, connection })} />
                                </motion.li>
                            ))}
                        </AnimatePresence>
                    </ul>
                )}
            </Card>
            {creating && <MetaConnectionDialog connection={null} onClose={() => setCreating(false)} />}
            {opened?.action === "edit" && <MetaConnectionDialog connection={opened.connection} onClose={close} />}
            {opened?.action === "reconnect" && <MetaReconnectDialog connection={opened.connection} onClose={close} />}
            {opened?.action === "test" && <MetaTestDialog connection={opened.connection} onClose={close} />}
            {opened?.action === "mode" && <MetaModeDialog connection={opened.connection} onClose={close} />}
            {opened?.action === "diagnostics" && <MetaDiagnosticsDialog connection={opened.connection} onClose={close} />}
        </div>
    )
}
