"use client"

import { useState } from "react"
import { useRouter } from "next/navigation"
import { motion } from "framer-motion"
import { Plug } from "lucide-react"
import { CadastroHeader } from "@/features/cadastros/components/CadastroHeader"
import { CadastroTableCard } from "@/features/cadastros/components/CadastroTableCard"
import { CadastroTableSkeleton } from "@/features/cadastros/components/CadastroTableSkeleton"
import { IN_DEVELOPMENT_INTEGRATIONS, integrationPath, type IntegrationId } from "@/lib/integrations/catalog"
import { usePermissions } from "@/features/users/hooks/usePermissions"
import { InDevelopmentBadge } from "@/features/layout/components/ModulePlaceholder"
import { useIntegrations } from "../hooks/useIntegrations"
import { useIntegrationStatusLive } from "../hooks/useIntegrationStatusLive"
import { IntegrationListItem, LIST_ITEM_TRANSITION, LIST_ITEM_VARIANTS } from "./IntegrationListItem"
import { IntegrationDebugDialog } from "./IntegrationDebugDialog"
import { IntegrationTestDialog } from "./IntegrationTestDialog"
import { PAGE_TITLES } from "@/features/layout/page-titles"

export { DEBUG_DISABLED_REASON } from "./debug-reason"

/**
 * Lista das integrações. Sem `parentId`, só as de primeiro nível (com o cabeçalho); com `parentId`,
 * só as filhas daquela integração (ex.: provedores dentro de "Inteligência artificial"), sem cabeçalho.
 * Cada item é um botão que abre a página da integração; Testar conexão e Debug ficam fora dele.
 */
export function IntegrationList({ parentId }: { parentId?: IntegrationId } = {}) {
    const router = useRouter()
    const { data: all = [], isLoading, isError } = useIntegrations()
    const integrations = all.filter((integration) => (integration.parent ?? undefined) === parentId)
    const { can } = usePermissions()
    // Integrações futuras: só a linha informativa, sem status, teste, debug nem edição.
    const inDevelopment = parentId ? [] : IN_DEVELOPMENT_INTEGRATIONS.filter((item) => can(item.viewKey))
    const [testing, setTesting] = useState<IntegrationId | null>(null)
    const [debugging, setDebugging] = useState<IntegrationId | null>(null)
    useIntegrationStatusLive(integrations.map((integration) => integration.id))

    return (
        <div className="flex flex-col gap-6">
            {!parentId && (
                <CadastroHeader
                    title={PAGE_TITLES.integrations}
                    description="Serviços usados pelo CRM: status da conexão, configuração e logs de debug"
                />
            )}

            <CadastroTableCard>
                {isLoading ? (
                    <CadastroTableSkeleton columns={4} rows={6} />
                ) : isError ? (
                    <p className="p-6 text-center text-sm text-destructive">Não foi possível carregar as integrações.</p>
                ) : integrations.length === 0 && inDevelopment.length === 0 ? (
                    <div className="flex flex-col items-center gap-3 py-16 text-muted-foreground">
                        <Plug className="h-12 w-12 opacity-20" />
                        <p>Nenhuma integração disponível para o seu perfil</p>
                    </div>
                ) : (
                    <motion.ul initial="hidden" animate="visible" variants={{ visible: { transition: { staggerChildren: 0.04 } } }} className="divide-y">
                        {integrations.map((integration) => (
                            <IntegrationListItem
                                key={integration.id}
                                integration={integration}
                                onOpen={() => router.push(integrationPath(integration.id))}
                                onTest={() => setTesting(integration.id)}
                                onDebug={() => setDebugging(integration.id)}
                            />
                        ))}
                        {inDevelopment.map((item) => (
                            <motion.li
                                key={item.id}
                                variants={LIST_ITEM_VARIANTS}
                                transition={LIST_ITEM_TRANSITION}
                                className="flex items-center gap-3 bg-muted/20 px-3 py-3"
                                aria-disabled="true"
                            >
                                <span className="inline-block h-2.5 w-2.5 shrink-0 rounded-full bg-muted-foreground/30" aria-hidden />
                                <div className="min-w-0 flex-1">
                                    <p className="font-medium text-muted-foreground">{item.name}</p>
                                    <p className="truncate text-xs text-muted-foreground" title={item.description}>
                                        {item.description}
                                    </p>
                                </div>
                                <InDevelopmentBadge />
                            </motion.li>
                        ))}
                    </motion.ul>
                )}
            </CadastroTableCard>

            <IntegrationTestDialog integrationId={testing} onOpenChange={(open) => !open && setTesting(null)} />
            <IntegrationDebugDialog integrationId={debugging} onOpenChange={(open) => !open && setDebugging(null)} />
        </div>
    )
}
