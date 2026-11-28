"use client"

import type { ReactNode } from "react"
import { defineIntegrationClient, IntegrationsProvider, type IntegrationClientAdapter, type IntegrationEditorFormProps, type IntegrationTabRouteHook, type IntegrationsRealtimeClient } from "@nandobfer/integracoes/react"
import { api } from "@/lib/api"
import { aiProviderOfIntegration } from "@/lib/ai/providers"
import { INTEGRATION_IDS, INTEGRATIONS_BASE_PATH, type IntegrationId } from "@/lib/integrations/catalog"
import { acquireChannel, isPusherClientAvailable, releaseChannel } from "@/lib/pusher/client"
import { useRealtimeConnection } from "@/lib/pusher/useRealtimeConnection"
import Link from "next/link"
import { EmptyState } from "@/components/zaturno/empty-state"
import { AiEditorForm } from "@/features/ai/components/AiEditorForm"
import { AiProviderEditorForm } from "@/features/ai/components/provider/AiProviderEditorForm"
import { EngramindEditorForm } from "@/features/engramind/components/EngramindEditorForm"
import { PerfixEditorForm } from "@/features/perfix/components/PerfixEditorForm"
import { StorageEditorForm } from "@/features/storage/components/StorageEditorForm"
import { CrmEditorForm } from "../components/detail/CrmEditorForm"
import { MetaEditorForm } from "../components/meta/MetaEditorForm"
import { useUrlTab } from "../components/tabs/useUrlTab"
import { integrationsRegistry } from "./definitions"

/**
 * Partes de cliente das integrações do CRM: o formulário de cada uma (abas no caminho, ZC-27) e o provedor da central
 * montado nas páginas de Integrações, com o axios do projeto e o Pusher do app.
 */

function AiProviderEditor(props: IntegrationEditorFormProps) {
    const provider = aiProviderOfIntegration(props.def.id as IntegrationId)
    return provider ? <AiProviderEditorForm {...props} provider={provider} /> : <CrmEditorForm {...props} />
}

const EDITORS: Partial<Record<IntegrationId, IntegrationClientAdapter["editor"]>> = {
    ai: AiEditorForm,
    storage_s3: StorageEditorForm,
    engramind: EngramindEditorForm,
    meta: MetaEditorForm,
    perfix: PerfixEditorForm,
}

export const CRM_CLIENT_ADAPTERS: readonly IntegrationClientAdapter[] = INTEGRATION_IDS.map((id) =>
    defineIntegrationClient({ id, editor: EDITORS[id] ?? (aiProviderOfIntegration(id) ? AiProviderEditor : CrmEditorForm) }),
)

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
    return (
        <IntegrationsProvider registry={integrationsRegistry} clients={CRM_CLIENT_ADAPTERS} api={api} apiBasePath="/api" realtime={realtime} slots={SLOTS} tabRoute={useCrmTabRoute}>
            {children}
        </IntegrationsProvider>
    )
}
