"use client"

import { useState } from "react"
import { AnimatePresence, motion } from "framer-motion"
import { KeyRound, Plus } from "lucide-react"
import { Button } from "@/components/ui/button"
import { Skeleton } from "@/components/ui/skeleton"
import { ErrorState } from "@/components/feedback/ErrorState"
import { apiErrorMessage } from "@/lib/api"
import type { PersonalApiTokenDto } from "@/features/mcp/types"
import { usePermissions } from "../../hooks/usePermissions"
import { usePersonalApiTokens, useRevokePersonalApiToken } from "../../hooks/usePersonalApiTokens"
import { CreatePersonalTokenDialog } from "./mcp/CreatePersonalTokenDialog"
import { McpConnectCard } from "./mcp/McpConnectCard"
import { PersonalTokenList } from "./mcp/PersonalTokenList"
import { RevokePersonalTokenDialog } from "./mcp/RevokePersonalTokenDialog"

/**
 * "Meu perfil" › Acesso por agentes (MCP) (ZC-19): só aparece com `profile.api_token.view` (que também é exigida
 * para o token funcionar). Com `profile.api_token.manage`: gerar, gerar outro e revogar. O valor completo do token
 * aparece uma única vez, no diálogo de criação.
 */
export function ProfileMcpTab() {
    const { can } = usePermissions()
    const canManage = can("profile.api_token.manage")
    const tokens = usePersonalApiTokens()
    const revoke = useRevokePersonalApiToken()
    const [creating, setCreating] = useState(false)
    const [replacing, setReplacing] = useState<PersonalApiTokenDto | null>(null)
    const [revoking, setRevoking] = useState<PersonalApiTokenDto | null>(null)
    const list = tokens.data ?? []

    return (
        <div className="space-y-4">
            <McpConnectCard />
            <section className="rounded-md border bg-card p-4" aria-labelledby="mcp-tokens-title">
                <div className="flex flex-wrap items-start justify-between gap-2">
                    <div>
                        <h2 id="mcp-tokens-title" className="text-sm font-semibold">
                            Tokens de acesso
                        </h2>
                        <p className="mt-0.5 text-xs text-muted-foreground">Cada agente com o seu token. O agente age como você, com as suas empresas e permissões.</p>
                    </div>
                    {canManage && (
                        <Button type="button" size="sm" onClick={() => setCreating(true)}>
                            <Plus className="mr-1.5 h-3.5 w-3.5" aria-hidden /> Gerar token
                        </Button>
                    )}
                </div>
                <AnimatePresence mode="wait" initial={false}>
                    {tokens.isLoading ? (
                        <motion.div key="loading" className="mt-3 space-y-2">
                            <Skeleton className="h-10 w-full" />
                            <Skeleton className="h-10 w-full" />
                        </motion.div>
                    ) : tokens.isError ? (
                        <motion.div key="error" className="mt-3">
                            <ErrorState title="Não foi possível carregar os tokens" description={apiErrorMessage(tokens.error, "Tente novamente.")} onRetry={() => void tokens.refetch()} />
                        </motion.div>
                    ) : list.length === 0 ? (
                        <motion.div key="empty" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} className="mt-3 flex flex-col items-center gap-2 rounded-md border border-dashed p-4 text-center text-xs text-muted-foreground">
                            <KeyRound className="h-5 w-5" aria-hidden />
                            <span>Você não tem tokens de acesso ativos.</span>
                            {canManage && (
                                <Button type="button" size="sm" variant="outline" onClick={() => setCreating(true)}>
                                    Gerar o primeiro token
                                </Button>
                            )}
                        </motion.div>
                    ) : (
                        <motion.div key="list" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} className="mt-3">
                            <PersonalTokenList tokens={list} canManage={canManage} onReplace={setReplacing} onRevoke={setRevoking} />
                        </motion.div>
                    )}
                </AnimatePresence>
            </section>

            <CreatePersonalTokenDialog open={creating} onOpenChange={setCreating} />
            <CreatePersonalTokenDialog open={replacing !== null} onOpenChange={(open) => !open && setReplacing(null)} replacing={replacing} />
            <RevokePersonalTokenDialog
                token={revoking}
                onCancel={() => setRevoking(null)}
                onConfirm={(token) => {
                    revoke.mutate(token.id)
                    setRevoking(null)
                }}
            />
        </div>
    )
}
