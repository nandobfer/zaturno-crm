"use client"

import { useMemo, useState } from "react"
import Link from "next/link"
import * as nextNavigation from "next/navigation"
import { AnimatePresence, motion } from "framer-motion"
import { QueryClient, QueryClientProvider, useQuery } from "@tanstack/react-query"
import { toast } from "sonner"
import "@xyflow/react/dist/style.css"
import { ChannelDetail, createHttpDataSource, EngramindNetwork, EngramindProvider, type NavigationAdapter, type RenderLinkProps } from "@engramind/client/react"
import { EmptyState } from "@/components/zaturno/empty-state"
import { Skeleton } from "@/components/zaturno/skeleton"
import { ErrorState } from "@/components/feedback/ErrorState"
import { api, apiErrorMessage } from "@/lib/api"
import type { ApiResponse } from "@/lib/types/api"
import { unwrapApi } from "@/features/clients/hooks/useClients"
import { guideTarget } from "@/features/guides/catalog/targets"
import { segmentsAfter } from "@/features/layout/tabs/useTabRoute"
import { ENGRAMIND_APP } from "../../constants"
import { APP_UNIVERSE_LABELS_PATH, APP_UNIVERSE_PROXY_PATH, MEMORIES_TAB_PATH, memoriesChannelHref } from "../../display/app-universe"
import { labelsFromRecord } from "../../display/channel-labels"
import { MemoriesNotConfigured } from "./MemoriesNotConfigured"

const navigation: NavigationAdapter = {
    useRouter: () => nextNavigation.useRouter(),
    usePathname: () => nextNavigation.usePathname(),
    useSearchParams: () => nextNavigation.useSearchParams(),
}
const renderLink = ({ href, children, ...props }: RenderLinkProps) => (
    <Link href={href} {...(props as Record<string, unknown>)}>
        {children}
    </Link>
)
const notify = (kind: "success" | "error" | "info" | "warning", message: string) => toast[kind](message)
const fade = { initial: { opacity: 0 }, animate: { opacity: 1 }, exit: { opacity: 0 }, transition: { duration: 0.18 } }

/** Código do erro da API do CRM (`{ code }` do axios). */
function errorCode(error: unknown): string | undefined {
    return (error as { response?: { data?: { code?: string } } } | null)?.response?.data?.code
}

/** Rede do app (escopo único, com `QueryClient` próprio: as chaves da lib não levam a fonte de dados). */
function AppUniverse({ labels, channelSlug }: { labels: Record<string, import("@engramind/client/react").ChannelLabel>; channelSlug: string | null }) {
    const [queryClient] = useState(() => new QueryClient({ defaultOptions: { queries: { refetchOnWindowFocus: false, staleTime: 30_000 } } }))
    const dataSource = useMemo(() => createHttpDataSource({ basePath: APP_UNIVERSE_PROXY_PATH }), [])
    const channelLabels = useMemo(() => labelsFromRecord(labels), [labels])
    return (
        <QueryClientProvider client={queryClient}>
            <EngramindProvider
                dataSource={dataSource}
                mode="app"
                app={ENGRAMIND_APP}
                appName="Zaturno CRM"
                events={null}
                navigation={navigation}
                renderLink={renderLink}
                notify={notify}
                channelLabels={channelLabels}
                hideChannelSlug
                hrefs={{ network: MEMORIES_TAB_PATH, channel: memoriesChannelHref }}
                storagePrefix="zaturno:app:"
            >
                {channelSlug ? <ChannelDetail slug={channelSlug} /> : <EngramindNetwork />}
            </EngramindProvider>
        </QueryClientProvider>
    )
}

/**
 * Aba "Memórias" da integração Engramind (ZC-71): a rede de memórias do app inteiro (agentes × canais), só leitura,
 * com os nomes legíveis dos canais; um canal abre em `.../memorias/canais/<slug>`. Sem o token do app, o aviso de
 * "não configurado"; sem a permissão de ver as memórias, o motivo (nunca uma lista parcial); token recusado ou
 * serviço fora, o erro com "Tentar novamente".
 */
export function EngramindMemoriesTab({ configured }: { configured: boolean }) {
    const pathname = nextNavigation.usePathname()
    const rest = segmentsAfter(pathname, MEMORIES_TAB_PATH)
    const channelSlug = rest[0] === "canais" && rest[1] ? rest.slice(1).join("/") : null
    const labels = useQuery({
        queryKey: ["integrations", "engramind", "app-universe-labels"],
        enabled: configured,
        retry: false,
        queryFn: async () => unwrapApi((await api.get<ApiResponse<Record<string, import("@engramind/client/react").ChannelLabel>>>(APP_UNIVERSE_LABELS_PATH)).data),
    })

    return (
        <div className="min-w-0" {...guideTarget("engramind.memorias")}>
            <AnimatePresence mode="wait" initial={false}>
                {!configured ? (
                    <motion.div key="not-configured" {...fade}>
                        <MemoriesNotConfigured />
                    </motion.div>
                ) : labels.isLoading ? (
                    <motion.div key="loading" {...fade}>
                        <Skeleton shape="rect" height="28rem" />
                    </motion.div>
                ) : labels.isError && errorCode(labels.error) === "ENGRAMIND_MEMORIES_FORBIDDEN" ? (
                    <motion.div key="forbidden" {...fade}>
                        <EmptyState icon="lock" title="Memórias indisponíveis para o seu perfil" description={apiErrorMessage(labels.error, "Sem permissão para ver a rede de memórias.")} />
                    </motion.div>
                ) : labels.isError || !labels.data ? (
                    <motion.div key="error" {...fade}>
                        <ErrorState title="Não foi possível carregar a rede de memórias" description={apiErrorMessage(labels.error, "Confira o token do app na aba Geral e tente novamente.")} onRetry={() => void labels.refetch()} />
                    </motion.div>
                ) : Object.keys(labels.data).length === 0 ? (
                    <motion.div key="empty" {...fade}>
                        <EmptyState icon="share-2" title="Nenhum canal de memórias ainda" description="Os canais aparecem quando os agentes gravam as primeiras memórias ou depois da configuração automática na aba Rede de memórias." />
                    </motion.div>
                ) : (
                    <motion.div key={channelSlug ? `canal-${channelSlug}` : "rede"} {...fade}>
                        <AppUniverse labels={labels.data} channelSlug={channelSlug} />
                    </motion.div>
                )}
            </AnimatePresence>
        </div>
    )
}
