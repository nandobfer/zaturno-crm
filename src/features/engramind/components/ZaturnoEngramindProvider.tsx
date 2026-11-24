"use client"

import { createContext, useContext, useMemo, useState, type ReactNode } from "react"
import Link from "next/link"
import * as nextNavigation from "next/navigation"
import { QueryClient, QueryClientProvider } from "@tanstack/react-query"
import { toast } from "sonner"
// A lib não importa CSS: a folha do React Flow (canvas do universo) entra aqui; a do react-day-picker já vem do calendário do CRM.
import "@xyflow/react/dist/style.css"
import { universeUsesRelated } from "@engramind/client"
import { EngramindProvider, type ChannelLabel, type NavigationAdapter, type PartialMessages, type RenderLinkProps } from "@engramind/client/react"
import { ENGRAMIND_APP } from "../constants"
import { agentMemoryBasePath, agentMemoryScopeKey, type AgentMemoryScopeRef } from "../display/agent-memory-scope"
import { UNIVERSE_LAYOUT } from "../display/universe-layout"
import { agentMemorySource, useAgentMemoryLabels, useAgentMemoryRelated } from "../hooks/useAgentMemoryUniverse"
import { AgentMemoryRealtime } from "./AgentMemoryRealtime"

// O adaptador da lib é lido na renderização: importar o módulo do Next não pode falhar com mocks parciais nos testes.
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
const RELATED = universeUsesRelated(UNIVERSE_LAYOUT)

const DEFAULT_MESSAGES: PartialMessages = {
    "network.agentEmpty": "Nenhuma memória ainda",
    "network.agentNoChannels": "Ainda não há memórias aqui",
    "network.agentMissing.title": "Memórias indisponíveis",
    "network.agentMissing.description": "O agente ainda não foi configurado. Execute a configuração automática em Administração › Integrações › Engramind.",
}

interface ScopeLabels {
    labels: ReadonlyMap<string, ChannelLabel>
    ready: boolean
}

const ScopeLabelsContext = createContext<ScopeLabels>({ labels: new Map(), ready: false })

/** Rótulos dos canais do escopo (o universo só mostra os canais que estão aqui). */
export const useScopeLabels = () => useContext(ScopeLabelsContext)

function EngramindRoot({ scopeRef, messages, children }: { scopeRef: AgentMemoryScopeRef; messages?: PartialMessages; children: ReactNode }) {
    const basePath = agentMemoryBasePath(scopeRef)
    const source = useMemo(() => agentMemorySource(basePath), [basePath])
    const labels = useAgentMemoryLabels(source)
    const related = useAgentMemoryRelated(source, RELATED)
    const merged = useMemo(() => ({ ...DEFAULT_MESSAGES, ...messages }), [messages])
    const scopeLabels = useMemo(() => ({ labels: labels.labels, ready: labels.isSuccess }), [labels.labels, labels.isSuccess])
    return (
        <EngramindProvider
            dataSource={source}
            mode="app"
            app={ENGRAMIND_APP}
            appName="Zaturno CRM"
            events={null}
            navigation={navigation}
            renderLink={renderLink}
            notify={notify}
            channelLabels={labels.labels}
            hideChannelSlug
            messages={merged}
            universeLayout={UNIVERSE_LAYOUT}
            relatedMemories={related.map}
            storagePrefix="zaturno:"
        >
            <ScopeLabelsContext.Provider value={scopeLabels}>{children}</ScopeLabelsContext.Provider>
        </EngramindProvider>
    )
}

function ScopedQueryClient({ scopeRef, messages, children }: { scopeRef: AgentMemoryScopeRef; messages?: PartialMessages; children: ReactNode }) {
    // As chaves da lib não levam a fonte de dados: cada escopo tem o próprio cache, sem mostrar o de outro escopo.
    const [queryClient] = useState(() => new QueryClient({ defaultOptions: { queries: { refetchOnWindowFocus: false, staleTime: 30_000 } } }))
    return (
        <>
            {/* Fora do cache do escopo: a assinatura usa o usuário e a empresa do cache do app. */}
            <AgentMemoryRealtime scopeRef={scopeRef} queryClient={queryClient} />
            <QueryClientProvider client={queryClient}>
                <EngramindRoot scopeRef={scopeRef} messages={messages}>
                    {children}
                </EngramindRoot>
            </QueryClientProvider>
        </>
    )
}

/**
 * `EngramindProvider` do CRM (ZC-36): a lib `@engramind/client` no modo app pelo proxy do escopo, sem SSE (o tempo
 * real vem do Pusher do CRM), com o layout fixo aprovado, as similares, os rótulos legíveis e `hideChannelSlug`
 * (os slugs carregam ids). Um `QueryClient` por escopo, recriado quando o escopo muda. A fonte de dados da lib é
 * global ao módulo: uma tela monta um escopo só.
 */
export function ZaturnoEngramindProvider({ scopeRef, messages, children }: { scopeRef: AgentMemoryScopeRef; messages?: PartialMessages; children: ReactNode }) {
    return (
        <ScopedQueryClient key={agentMemoryScopeKey(scopeRef)} scopeRef={scopeRef} messages={messages}>
            {children}
        </ScopedQueryClient>
    )
}
