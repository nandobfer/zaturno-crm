"use client"

import { useEffect, useState } from "react"
import { AnimatePresence, motion } from "framer-motion"
import { Link2, Megaphone } from "lucide-react"
import { toast } from "sonner"
import { ErrorState } from "@/components/feedback/ErrorState"
import { listItem } from "@/components/motion/presets"
import { Alert } from "@/components/zaturno/alert"
import { Button } from "@/components/zaturno/button"
import { Card } from "@/components/zaturno/card"
import { EmptyState } from "@/components/zaturno/empty-state"
import { Skeleton } from "@/components/zaturno/skeleton"
import { apiErrorMessage } from "@/lib/api"
import { guideTarget } from "@/features/guides/catalog/targets"
import { usePermissions } from "@/features/users/hooks/usePermissions"
import { AUTHORIZATION_RETURNS, type AuthorizationReturn } from "../../google-ads/constants"
import type { GoogleAdsDto } from "../../google-ads/types"
import { useAuthorizeGoogle, useGoogleAds } from "../../hooks/useGoogleAds"
import { ConnectionCard } from "./ConnectionCard"
import { DeliveriesCard } from "./DeliveriesCard"
import { MappingCard } from "./MappingCard"
import { MappingDialog } from "./MappingDialog"

/** O callback volta com `?google=<resultado>`: avisa uma vez e limpa o endereço. */
function useAuthorizationReturn() {
    useEffect(() => {
        const url = new URL(window.location.href)
        const result = url.searchParams.get("google")
        if (!result) return
        url.searchParams.delete("google")
        window.history.replaceState(null, "", `${url.pathname}${url.search}`)
        if (!(result in AUTHORIZATION_RETURNS)) return
        const message = AUTHORIZATION_RETURNS[result as AuthorizationReturn]
        if (result === "conectado") toast.success(message)
        else toast.error(message)
    }, [])
}

function Connections({ data, canConfigure }: { data: GoogleAdsDto; canConfigure: boolean }) {
    const authorize = useAuthorizeGoogle()
    const start = (id: string | null) => authorize.mutate(id, { onError: (error) => toast.error(apiErrorMessage(error, "Não foi possível abrir a autorização do Google.")) })
    const starting = (id: string | null) => (authorize.isPending || authorize.isSuccess) && authorize.variables === id
    const connect = (label: string) => (
        <Button type="button" appearance="primary" iconBefore="plus" isLoading={starting(null)} onClick={() => start(null)} {...guideTarget("marketing.google-conectar")}>
            {label}
        </Button>
    )
    const allowed = canConfigure && data.configurado
    return (
        <Card icon={<Link2 />} title="Contas do Google Ads" description="Conecte a conta Google que administra os anúncios e escolha as contas usadas." actions={allowed && data.conexoes.length > 0 ? connect("Conectar outra") : undefined} {...guideTarget("marketing.google-contas")}>
            {data.conexoes.length === 0 ? (
                <EmptyState
                    icon="link"
                    title={data.configurado ? "Nenhuma conta conectada" : "Google Ads ainda não disponível"}
                    description={!data.configurado ? "A administração do Zaturno precisa cadastrar o aplicativo do Google em Integrações › Marketing." : canConfigure ? "A autorização acontece na tela do Google. Conectar não envia nenhum dado." : "Quem configura o Marketing da empresa pode conectar a conta."}
                    action={allowed ? connect("Conectar com o Google") : undefined}
                />
            ) : (
                <ul className="space-y-4" aria-label="Conexões">
                    <AnimatePresence mode="popLayout" initial={false}>
                        {data.conexoes.map((item) => (
                            <motion.li key={item.id} variants={listItem} initial="hidden" animate="visible" exit="exit">
                                <ConnectionCard connection={item} canConfigure={canConfigure} onReconnect={() => start(item.id)} reconnecting={starting(item.id)} />
                            </motion.li>
                        ))}
                    </AnimatePresence>
                </ul>
            )}
        </Card>
    )
}

function Mappings({ data, canConfigure }: { data: GoogleAdsDto; canConfigure: boolean }) {
    const [opened, setOpened] = useState<{ id: string | null } | null>(null)
    const hasAction = data.conexoes.some((item) => item.situacao === "ativa" && item.acoes.length > 0)
    const missing = data.eventos.length === 0 ? "Cadastre primeiro um evento comercial em Conversões." : !hasAction ? "Escolha primeiro uma conta com uma ação de conversão de importação de cliques." : null
    const create = (label: string) => (
        <Button type="button" appearance="primary" iconBefore="plus" onClick={() => setOpened({ id: null })}>
            {label}
        </Button>
    )
    const editing = opened?.id ? (data.vinculos.find((item) => item.id === opened.id) ?? null) : null
    return (
        <Card icon={<Megaphone />} title="Vínculos" description="Diga qual evento comercial alimenta qual ação de conversão. Todo vínculo começa em simulação local." actions={canConfigure && !missing && data.vinculos.length > 0 ? create("Novo vínculo") : undefined} {...guideTarget("marketing.google-vinculos")}>
            {data.vinculos.length === 0 ? (
                <EmptyState icon="link" title="Nenhum vínculo" description={missing ?? "Escolha o evento, a origem e a ação do Google Ads."} action={canConfigure && !missing ? create("Criar primeiro vínculo") : undefined} />
            ) : (
                <ul className="space-y-4" aria-label="Vínculos">
                    <AnimatePresence mode="popLayout" initial={false}>
                        {data.vinculos.map((item) => (
                            <motion.li key={item.id} variants={listItem} initial="hidden" animate="visible" exit="exit">
                                <MappingCard mapping={item} scopeOk={data.podeAtivar} canEdit={canConfigure && hasAction} onEdit={() => setOpened({ id: item.id })} />
                            </motion.li>
                        ))}
                    </AnimatePresence>
                </ul>
            )}
            {opened && (opened.id === null || editing) && <MappingDialog data={data} item={editing} onClose={() => setOpened(null)} />}
        </Card>
    )
}

/** Configurações › Marketing › Google Ads (ZC-98): contas, vínculos e envios. */
export function MarketingGoogleAdsTab() {
    useAuthorizationReturn()
    const query = useGoogleAds()
    const { can, canAny } = usePermissions()
    if (query.isLoading) {
        return (
            <div className="space-y-3" aria-busy="true">
                <Skeleton shape="rect" height="12rem" />
                <Skeleton shape="rect" height="12rem" />
            </div>
        )
    }
    if (query.isError || !query.data) return <ErrorState title="Não foi possível carregar o Google Ads" description={apiErrorMessage(query.error, "Tente novamente.")} onRetry={() => void query.refetch()} />
    const { data } = query
    const canConfigure = can("marketing.configure")
    return (
        <div className="space-y-4">
            {data.indisponivel && <Alert appearance="warning">{data.indisponivel}</Alert>}
            <Connections data={data} canConfigure={canConfigure} />
            <Mappings data={data} canConfigure={canConfigure} />
            {canAny(["marketing.view", "marketing.manage_sends"]) && can("funnel.view") && <DeliveriesCard />}
        </div>
    )
}
