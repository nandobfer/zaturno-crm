"use client"

import { useState } from "react"
import { AnimatePresence, motion } from "framer-motion"
import { MonitorSmartphone } from "lucide-react"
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
import { META_WEB_SHARING_NOTICE } from "../../conversions/destinations/meta-web/constants"
import type { MetaWebConnectionDto } from "../../conversions/destinations/meta-web/types"
import { useMetaWebConnections, useMetaWebDiagnostics, useReconnectMetaWeb } from "../../hooks/useMetaWeb"
import { DiagnosticsDialog } from "../meta/DiagnosticsDialog"
import { ReconnectDialog } from "../meta/ReconnectDialog"
import { MetaWebCard } from "./MetaWebCard"
import { MetaWebDialog } from "./MetaWebDialog"
import { MetaWebModeDialog } from "./MetaWebModeDialog"
import { MetaWebTestDialog } from "./MetaWebTestDialog"

export type MetaWebAction = "edit" | "reconnect" | "test" | "activate" | "pause" | "revoke" | "diagnostics"
type Opened = { action: MetaWebAction; connection: MetaWebConnectionDto }

/** Configurações › Marketing › Meta Ads (ZC-99): envia à Meta os formulários do site e os eventos do CRM. */
export function MetaWebTab() {
    const connections = useMetaWebConnections()
    const { can } = usePermissions()
    const [creating, setCreating] = useState(false)
    const [opened, setOpened] = useState<Opened | null>(null)
    const canConfigure = can("marketing.configure")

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
        <Button type="button" appearance="primary" iconBefore="plus" onClick={() => setCreating(true)} {...guideTarget("marketing.meta-ads-novo")}>
            Novo vínculo
        </Button>
    )
    return (
        <div className="space-y-4">
            <Alert appearance="information">{META_WEB_SHARING_NOTICE}</Alert>
            <Card
                icon={<MonitorSmartphone />}
                title="Vínculos"
                description="Informam à Meta os formulários enviados no site e os resultados do CRM. Todo vínculo começa em simulação."
                actions={canConfigure && items.length > 0 ? create : undefined}
                {...guideTarget("marketing.meta-ads-vinculos")}
            >
                {items.length === 0 ? (
                    <EmptyState icon="megaphone" title="Nenhum vínculo cadastrado" description={canConfigure ? "Tenha em mãos a conta de anúncios, a empresa, o conjunto de dados e um token com permissão de eventos." : "Quem configura o Marketing da empresa pode cadastrar o vínculo."} action={canConfigure ? create : undefined} />
                ) : (
                    <ul className="space-y-3" aria-label="Vínculos com a Meta Ads">
                        <AnimatePresence mode="popLayout" initial={false}>
                            {items.map((connection) => (
                                <motion.li key={connection.id} variants={listItem} initial="hidden" animate="visible" exit="exit">
                                    <MetaWebCard connection={connection} onAction={(action) => setOpened({ action, connection })} />
                                </motion.li>
                            ))}
                        </AnimatePresence>
                    </ul>
                )}
            </Card>
            {creating && <MetaWebDialog connection={null} onClose={() => setCreating(false)} />}
            {opened && <OpenedDialog {...opened} onClose={() => setOpened(null)} />}
        </div>
    )
}

function OpenedDialog({ action, connection, onClose }: Opened & { onClose: () => void }) {
    if (action === "edit") return <MetaWebDialog connection={connection} onClose={onClose} />
    if (action === "reconnect") return <Reconnect connection={connection} onClose={onClose} />
    if (action === "test") return <MetaWebTestDialog connection={connection} onClose={onClose} />
    if (action === "diagnostics") return <Diagnostics connection={connection} onClose={onClose} />
    return <MetaWebModeDialog connection={connection} acao={action} onClose={onClose} />
}

type DialogProps = { connection: MetaWebConnectionDto; onClose: () => void }

function Reconnect({ connection, onClose }: DialogProps) {
    return <ReconnectDialog connection={connection} reconnect={useReconnectMetaWeb()} onClose={onClose} />
}

function Diagnostics({ connection, onClose }: DialogProps) {
    return <DiagnosticsDialog nome={connection.nome} diagnostics={useMetaWebDiagnostics(connection.id)} onClose={onClose} />
}
