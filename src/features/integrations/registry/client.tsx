"use client"

import { useMemo, type ReactNode } from "react"
import { useRouter } from "next/navigation"
import { authClient } from "@nandobfer/integracoes/auth/react"
import { engramindClient } from "@nandobfer/integracoes/engramind/react"
import { exaClient } from "@nandobfer/integracoes/exa/react"
import { pagamentosClient } from "@nandobfer/integracoes/pagamentos/react"
import { perfixClient } from "@nandobfer/integracoes/perfix/react"
import { temaClient } from "@nandobfer/integracoes/tema/react"
import { termosClient } from "@nandobfer/integracoes/termos/react"
import { planosClient } from "@nandobfer/integracoes/planos/react"
import { landingClient } from "@nandobfer/integracoes/landing/react"
import { guiasClient } from "@nandobfer/integracoes/guias/react"
import { aiClientAdapters } from "@nandobfer/integracoes/ia/react"
import { defineIntegrationClient, IntegrationsProvider, type IntegrationClientAdapter, type IntegrationTabRouteHook, type IntegrationsRealtimeClient } from "@nandobfer/integracoes/react"
import { api } from "@/lib/api"
import { INTEGRATION_IDS, INTEGRATIONS_BASE_PATH, integrationPath, type IntegrationId } from "@/lib/integrations/catalog"
import { DEFAULT_PLATFORM_PRIMARY, derivePlatformTheme } from "@/lib/platform-theme/derive"
import { PLATFORM_ASSET_INFO, PLATFORM_ASSETS } from "@/lib/platform-theme/assets"
import { Markdown } from "@/components/crm/markdown"
import { MarkdownField } from "@/components/crm/markdown-field"
import { UnsavedChangesDialog } from "@/components/feedback/UnsavedChangesDialog"
import { useUnsavedChangesGuard } from "@/features/layout/hooks/useUnsavedChangesGuard"
import { guideTarget, guideTargetById } from "@/features/guides/catalog/targets"
import { ENGRAMIND_APP } from "@/features/engramind/constants"
import { ThemePreview } from "@/features/platform-theme/components/ThemePreview"
import { acquireChannel, isPusherClientAvailable, releaseChannel } from "@/lib/pusher/client"
import { integrationChannel } from "@/lib/pusher/channel-names"
import { useRealtimeConnection } from "@/lib/pusher/useRealtimeConnection"
import Link from "next/link"
import { EmptyState } from "@/components/zaturno/empty-state"
import { agentsHubTabs } from "@/features/ai/components/AgentsHubTabs"
import { AI_TABS } from "@/features/ai/constants"
import { useAiFeatureRealtime } from "@/features/ai/hooks/useAi"
import { StorageEditorForm } from "@/features/storage/components/StorageEditorForm"
import { CrmEditorForm } from "../components/detail/CrmEditorForm"
import { MetaEditorForm } from "../components/meta/MetaEditorForm"
import { useUrlTab } from "../components/tabs/useUrlTab"
import { PLANOS_CLIENT_OPTIONS } from "../components/planos/plans-module"
import { LANDING_CLIENT_OPTIONS } from "../components/landing/landing-module"
import { GUIAS_CLIENT_OPTIONS } from "../components/guides/guides-module"
import { integrationsRegistry } from "./definitions"

/**
 * Partes de cliente das integrações do CRM: o formulário de cada uma (abas no caminho, ZC-27) e o provedor da central
 * montado nas páginas de Integrações, com o axios do projeto e o Pusher do app.
 */

const EDITORS: Partial<Record<IntegrationId, IntegrationClientAdapter["editor"]>> = {
    storage_s3: StorageEditorForm,
    meta: MetaEditorForm,
}

/** Aviso de alterações não salvas do CRM no editor dos termos. */
function LegalUnsavedGuard({ dirty, onDiscard }: { dirty: boolean; onDiscard: () => void }) {
    const leave = useUnsavedChangesGuard({ dirty, onDiscard })
    return <UnsavedChangesDialog {...leave.dialog} />
}

/** Integrações que vêm de módulos da biblioteca, com os textos e as peças do CRM (ZC-71). */
function moduleClients(onThemeSaved: () => void): readonly IntegrationClientAdapter[] {
    return [
        // ZC-75: "Provedores de IA" (provedores, chaves, modelos e consumo), "Agentes" (uma aba por agente do Zaturno) e
        // a página de cada provedor, fixo ou customizado.
        ...aiClientAdapters({ tabs: agentsHubTabs(AI_TABS), useHubEffects: useAiFeatureRealtime }),
        authClient(),
        exaClient({ usages: [{ label: "Agente Garimpeiro", description: "Busca empresas na web para prospectar, a cada ciclo da rotina.", href: `${integrationPath("ai")}/agente-garimpeiro` }] }),
        perfixClient({
            texts: {
                globalRolesHref: "/administracao/perfis",
                groupsTitle: "Perfis por empresa",
                groupsDescription: "Dentro de uma empresa, os perfis dela substituem os globais de quem tem vínculo com perfil.",
                groupLabel: "Empresa",
                noGroupsTitle: "Nenhuma empresa",
                noGroupsDescription: "Os perfis de cada empresa aparecem aqui quando houver empresas cadastradas.",
                noGroupRolesTitle: "Nenhum perfil na empresa",
                noGroupRolesDescription: "Os perfis da empresa são preparados no primeiro acesso a ela.",
                groupRolesError: "Não foi possível carregar os perfis da empresa",
                groupRolesLink: (group) => ({ href: `/${group.slug}/perfis`, label: `Gerenciar os perfis de ${group.nome}` }),
                signupDescription: "Perfil dado a quem cria a própria conta pela tela de entrada ou pelo primeiro login com Google.",
                signupHelper:
                    "Aplica-se ao cadastro pela tela de entrada (Criar conta) e ao primeiro login com Google. Só perfis que restringem o escopo empresa: quem se cadastra cria a própria empresa e acessa só ela.",
            },
        }),
        termosClient({ MarkdownField, UnsavedGuard: LegalUnsavedGuard }),
        temaClient({
            defaultPrimary: DEFAULT_PLATFORM_PRIMARY,
            assets: PLATFORM_ASSETS.map((id) => ({ id, ...PLATFORM_ASSET_INFO[id] })),
            preview: ThemePreview,
            isAdjusted: (primaria) => derivePlatformTheme(primaria).adjusted,
            onSaved: onThemeSaved,
        }),
        pagamentosClient({ noOwnerLabel: "Sem empresa" }),
        // ZC-76: Planos, Landing Page e Guias com as peças do Zaturno (campos, prévias, catálogo e textos).
        planosClient(PLANOS_CLIENT_OPTIONS),
        landingClient(LANDING_CLIENT_OPTIONS),
        guiasClient(GUIAS_CLIENT_OPTIONS),
        engramindClient({
            app: ENGRAMIND_APP,
            appName: "Zaturno CRM",
            storagePrefix: "zaturno:app:",
            bootstrapDescription:
                "Cria os agentes (Atendente, Assistente e Garimpeiro), os canais globais, os canais das empresas, as assinaturas, os tokens dos agentes e o webhook. Pode ser repetida sem duplicar nada.",
            primaryAgentTokenLabel: "Token do Agente Atendente",
            pendingDescription: "Memórias gravadas pelos agentes enquanto o Engramind estava fora do ar. A rotina entrega a cada minuto.",
            healthDescription: "Como o atendimento está lendo as memórias do Engramind.",
        }),
    ]
}

/** Partes de cliente: as dos módulos e, nas demais, o formulário do CRM. */
export function crmClientAdapters(onThemeSaved: () => void = () => undefined): readonly IntegrationClientAdapter[] {
    const modules = moduleClients(onThemeSaved)
    const fromModule = new Set(modules.map((client) => client.id))
    const own = INTEGRATION_IDS.filter((id) => !fromModule.has(id)).map((id) => defineIntegrationClient({ id, editor: EDITORS[id] ?? CrmEditorForm }))
    return [...modules, ...own]
}

/** Pusher do app (contagem de referências por canal) para a central. */
const realtime: IntegrationsRealtimeClient = {
    isAvailable: isPusherClientAvailable,
    acquire: (channel) => acquireChannel(channel),
    release: releaseChannel,
    useConnectionState() {
        const state = useRealtimeConnection()
        return state === "disabled" ? "unavailable" : state
    },
}

/** Abas das páginas de integração no caminho (`/administracao/integracoes/<id>/<aba>`, ZC-27), como no resto do CRM. */
const useCrmTabRoute: IntegrationTabRouteHook = ({ basePath, tabs, fallback, hasChanges, discard }) => useUrlTab(basePath, tabs, fallback, hasChanges, discard)

/** Integração inexistente ou sem acesso: a mesma página genérica do CRM, sem revelar se ela existe. */
const SLOTS = {
    // Destaques dos guias de primeiros passos nos cards dos módulos (`data-guide`), só os registrados no catálogo.
    targetProps: (id: string) => (guideTargetById(id) ? guideTarget(id) : {}),
    renderMarkdown: (markdown: string) => <Markdown>{markdown}</Markdown>,
    notFound: (
        <EmptyState
            icon="search"
            title="Página não encontrada"
            description="Não encontramos o endereço solicitado."
            action={
                <Link href={INTEGRATIONS_BASE_PATH} className="font-medium text-link hover:underline">
                    Voltar para Integrações
                </Link>
            }
        />
    ),
}

/** Provedor da central de integrações (páginas de Integrações). */
export function CrmIntegrationsProvider({ children }: { children: ReactNode }) {
    const router = useRouter()
    // Salvar o tema recarrega o layout (cor e marca novas), como antes.
    const clients = useMemo(() => crmClientAdapters(() => router.refresh()), [router])
    return (
        <IntegrationsProvider registry={integrationsRegistry} clients={clients} api={api} apiBasePath="/api" realtime={realtime} appChannel={integrationChannel("ai_providers")} slots={SLOTS} tabRoute={useCrmTabRoute}>
            {children}
        </IntegrationsProvider>
    )
}
