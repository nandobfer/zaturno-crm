"use client"

import { IntegrationsCentral } from "@nandobfer/integracoes/react"
import { CrmIntegrationsProvider } from "../registry/client"

/** Central de integrações da biblioteca com o provedor do CRM (formulários, Pusher e axios do projeto). */
export function IntegrationsCentralPage({ slug }: { slug: string[] }) {
    return (
        <CrmIntegrationsProvider>
            <IntegrationsCentral slug={slug} />
        </CrmIntegrationsProvider>
    )
}
