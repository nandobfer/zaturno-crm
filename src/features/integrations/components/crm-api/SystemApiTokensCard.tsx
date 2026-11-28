"use client"

import { useState } from "react"
import { AnimatePresence, motion } from "framer-motion"
import { format } from "date-fns"
import { ptBR } from "date-fns/locale"
import { KeyRound } from "lucide-react"
import { Button, IconButton } from "@/components/zaturno/button"
import { Card } from "@/components/zaturno/card"
import { ConfirmDialog } from "@/components/zaturno/confirm-dialog"
import { Skeleton } from "@/components/zaturno/skeleton"
import { ErrorState } from "@/components/feedback/ErrorState"
import { listItem } from "@/components/motion/presets"
import { apiErrorMessage } from "@/lib/api"
import { usePermissions } from "@/features/users/hooks/usePermissions"
import type { SystemApiTokenDto } from "@/features/data-sources/types"
import { TOKEN_ENTITY_LABELS } from "@/features/data-sources/components/TokenFields"
import { useRevokeSystemApiToken, useSystemApiTokens } from "../../hooks/useSystemApiTokens"
import { cardMotion } from "@nandobfer/integracoes/react"
import { SystemTokenDialog } from "./SystemTokenDialog"

const day = (iso: string) => format(new Date(iso), "dd/MM/yyyy 'às' HH:mm", { locale: ptBR })

/**
 * Tokens do SISTEMA da API de entrada (`integrations.crm_api.tokens`): um token para várias empresas
 * escolhidas uma a uma. Gerar, editar empresas/entidades e revogar (com confirmação).
 */
export function SystemApiTokensCard() {
    const { can } = usePermissions()
    const allowed = can("integrations.crm_api.tokens")
    const query = useSystemApiTokens(allowed)
    const revoke = useRevokeSystemApiToken()
    const [editing, setEditing] = useState<SystemApiTokenDto | null | "novo">(null)
    const [revoking, setRevoking] = useState<SystemApiTokenDto | null>(null)
    const tokens = query.data?.tokens ?? []
    if (!allowed) return null

    return (
        <motion.div {...cardMotion} transition={{ ...cardMotion.transition, delay: 0.05 }}>
            <Card
                title="Tokens do sistema"
                description="Para um sistema central (ex.: ERP do grupo) enviar dados a várias empresas pela API de entrada. Cada empresa vê os tokens que a alcançam."
                actions={
                    <Button type="button" size="sm" appearance="primary" iconBefore="plus" onClick={() => setEditing("novo")} disabled={!query.data}>
                        Gerar token
                    </Button>
                }
            >
                <AnimatePresence mode="wait" initial={false}>
                    {query.isLoading ? (
                        <motion.div key="loading">
                            <Skeleton shape="rect" height="3rem" />
                        </motion.div>
                    ) : query.isError ? (
                        <motion.div key="error">
                            <ErrorState title="Não foi possível carregar os tokens do sistema" description={apiErrorMessage(query.error, "Tente novamente.")} onRetry={() => void query.refetch()} />
                        </motion.div>
                    ) : tokens.length === 0 ? (
                        <motion.p key="empty" className="flex items-center gap-2 rounded-md border border-dashed border-default p-3 text-xs text-subtle">
                            <KeyRound className="h-4 w-4" aria-hidden /> Nenhum token do sistema. Cada empresa ainda pode gerar o próprio em Configurações › Fontes de dados.
                        </motion.p>
                    ) : (
                        <motion.ul key="list" className="divide-y divide-default">
                            <AnimatePresence initial={false}>
                                {tokens.map((token) => (
                                    <motion.li key={token.id} variants={listItem} initial="hidden" animate="visible" exit="exit" className="flex flex-wrap items-start gap-3 py-2.5">
                                        <KeyRound className="mt-0.5 h-4 w-4 shrink-0 text-icon-brand" aria-hidden />
                                        <div className="min-w-0 flex-1 space-y-0.5">
                                            <p className="text-sm font-medium">
                                                {token.nome} <span className="font-mono text-xs text-subtle">{token.prefixo}…</span>
                                            </p>
                                            <p className="text-xs text-subtle">
                                                {token.entidades.map((entidade) => TOKEN_ENTITY_LABELS[entidade]).join(", ")} · {token.ultimoUsoEm ? `usado em ${day(token.ultimoUsoEm)}` : "ainda não usado"} · criado em {day(token.criadoEm)}
                                            </p>
                                            <p className="text-xs">
                                                {token.empresas.length} empresa(s): {token.empresas.map((empresa) => empresa.nome).join(", ")}
                                            </p>
                                        </div>
                                        <IconButton icon="pencil" label={`Editar ${token.nome}`} onClick={() => setEditing(token)} />
                                        <Button type="button" size="sm" appearance="danger-subtle" onClick={() => setRevoking(token)}>
                                            Revogar
                                        </Button>
                                    </motion.li>
                                ))}
                            </AnimatePresence>
                        </motion.ul>
                    )}
                </AnimatePresence>
            </Card>

            <SystemTokenDialog open={editing !== null} onOpenChange={(open) => !open && setEditing(null)} empresas={query.data?.empresas ?? []} token={editing === "novo" ? null : editing} />
            <ConfirmDialog
                open={revoking !== null}
                onOpenChange={(open) => !open && setRevoking(null)}
                title={`Revogar o token “${revoking?.nome}”?`}
                description={`O sistema que usa este token deixa de enviar dados na hora, para as ${revoking?.empresas.length} empresa(s). Não dá para desfazer: para voltar, gere um token novo.`}
                confirmLabel="Revogar"
                onConfirm={() => {
                    if (revoking) revoke.mutate(revoking.id)
                    setRevoking(null)
                }}
            />
        </motion.div>
    )
}
