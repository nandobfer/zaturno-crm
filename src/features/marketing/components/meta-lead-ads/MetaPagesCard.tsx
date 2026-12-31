"use client"

import { useState } from "react"
import { AnimatePresence, motion } from "framer-motion"
import { Flag, RefreshCw, ShieldCheck, Unplug } from "lucide-react"
import { toast } from "sonner"
import { listItem } from "@/components/motion/presets"
import { Alert } from "@/components/zaturno/alert"
import { Button } from "@/components/zaturno/button"
import { Card } from "@/components/zaturno/card"
import { ConfirmDialog } from "@/components/zaturno/confirm-dialog"
import { EmptyState } from "@/components/zaturno/empty-state"
import { Lozenge } from "@/components/zaturno/lozenge"
import { apiErrorMessage } from "@/lib/api"
import { guideTarget } from "@/features/guides/catalog/targets"
import { useDisconnectPage, useSyncPage, useVerifyPage } from "../../hooks/useMetaLeadAds"
import type { PageState } from "../../meta-lead-ads/constants"
import type { LeadAdsOverviewDto, MetaPageDto } from "../../meta-lead-ads/types"
import { MetaConnectDialog } from "./MetaConnectDialog"

const APPEARANCE: Record<PageState, "success" | "warning" | "neutral"> = { operacional: "success", reconectar: "warning", desconectada: "neutral" }

export function MetaPagesCard({ overview, canConfigure }: { overview: LeadAdsOverviewDto; canConfigure: boolean }) {
    const [connecting, setConnecting] = useState(false)
    const [disconnecting, setDisconnecting] = useState<MetaPageDto | null>(null)
    const disconnect = useDisconnectPage()
    const { login, paginas, indisponivel } = overview
    const connect = (
        <Button type="button" appearance="primary" iconBefore="plus" disabled={!login.disponivel || Boolean(indisponivel)} onClick={() => setConnecting(true)} {...guideTarget("marketing.meta-conectar")}>
            Conectar página
        </Button>
    )
    return (
        <Card icon={<Flag />} title="Páginas conectadas" description="Os formulários instantâneos do Facebook e do Instagram destas páginas entram direto no funil." actions={canConfigure && paginas.length > 0 ? connect : undefined} {...guideTarget("marketing.meta-paginas")}>
            <div className="space-y-3">
                {login.motivo && <Alert appearance="information">{login.motivo}</Alert>}
                {paginas.length === 0 ? (
                    <EmptyState icon="plug" title="Nenhuma página conectada" description={canConfigure ? "Conecte a página que recebe os formulários dos seus anúncios." : "Quem configura o Marketing da empresa pode conectar uma página."} action={canConfigure ? connect : undefined} />
                ) : (
                    <ul className="space-y-3" aria-label="Páginas conectadas">
                        <AnimatePresence mode="popLayout" initial={false}>
                            {paginas.map((page) => (
                                <motion.li key={page.id} variants={listItem} initial="hidden" animate="visible" exit="exit">
                                    <PageRow page={page} canConfigure={canConfigure} canConnect={login.disponivel && !indisponivel} onReconnect={() => setConnecting(true)} onDisconnect={() => setDisconnecting(page)} />
                                </motion.li>
                            ))}
                        </AnimatePresence>
                    </ul>
                )}
            </div>
            {connecting && <MetaConnectDialog login={login} onClose={() => setConnecting(false)} />}
            <ConfirmDialog
                open={Boolean(disconnecting)}
                onOpenChange={(open) => !open && setDisconnecting(null)}
                title={disconnecting ? `Desconectar “${disconnecting.nome}”?` : ""}
                description="O Zaturno apaga o acesso à página, pausa os formulários dela e cancela os recebimentos que ainda não viraram oportunidade. Oportunidades e configurações continuam."
                confirmLabel="Desconectar página"
                appearance="danger"
                errorMessage="Não foi possível desconectar. Tente de novo."
                onConfirm={async () => {
                    if (!disconnecting) return
                    await disconnect.mutateAsync(disconnecting.id)
                    toast.success("Página desconectada")
                    setDisconnecting(null)
                }}
            />
        </Card>
    )
}

interface PageRowProps {
    page: MetaPageDto
    canConfigure: boolean
    canConnect: boolean
    onReconnect: () => void
    onDisconnect: () => void
}

function PageRow({ page, canConfigure, canConnect, onReconnect, onDisconnect }: PageRowProps) {
    const verify = useVerifyPage()
    const sync = useSyncPage()
    const connected = page.estado !== "desconectada"
    const notify = (success: string) => ({ onSuccess: () => void toast.success(success), onError: (error: unknown) => void toast.error(apiErrorMessage(error, "A Meta não respondeu. Tente de novo.")) })
    return (
        <article className="space-y-3 rounded-lg border p-4" aria-label={page.nome}>
            <div className="flex flex-wrap items-start justify-between gap-2">
                <div className="min-w-0">
                    <h3 className="text-sm font-semibold wrap-anywhere">{page.nome}</h3>
                    <p className="text-xs text-muted-foreground">
                        {page.formulariosAtivos} de {page.formularios} formulários ativos
                    </p>
                </div>
                <Lozenge appearance={APPEARANCE[page.estado]}>{page.estadoLabel}</Lozenge>
            </div>
            {page.problema && <Alert appearance="warning">{page.problema}</Alert>}
            {canConfigure && (
                <div className="flex flex-wrap gap-1">
                    {page.estado !== "operacional" && (
                        <Button type="button" size="sm" appearance="primary" disabled={!canConnect} onClick={onReconnect}>
                            Reconectar
                        </Button>
                    )}
                    {connected && (
                        <>
                            <Button type="button" size="sm" appearance="subtle" iconBefore={RefreshCw} isLoading={sync.isPending} onClick={() => sync.mutate(page.id, notify("Formulários atualizados"))}>
                                Atualizar formulários
                            </Button>
                            <Button type="button" size="sm" appearance="subtle" iconBefore={ShieldCheck} isLoading={verify.isPending} onClick={() => verify.mutate(page.id, notify("Acesso confirmado pela Meta"))}>
                                Verificar acesso
                            </Button>
                            <Button type="button" size="sm" appearance="subtle" iconBefore={Unplug} onClick={onDisconnect}>
                                Desconectar
                            </Button>
                        </>
                    )}
                </div>
            )}
        </article>
    )
}
