"use client"

import { useState } from "react"
import { AnimatePresence, motion } from "framer-motion"
import { format } from "date-fns"
import { ptBR } from "date-fns/locale"
import { ExternalLink, KeyRound, Plus } from "lucide-react"
import { Button } from "@/components/ui/button"
import { Skeleton } from "@/components/ui/skeleton"
import {
    AlertDialog,
    AlertDialogAction,
    AlertDialogCancel,
    AlertDialogContent,
    AlertDialogDescription,
    AlertDialogFooter,
    AlertDialogHeader,
    AlertDialogTitle,
} from "@/components/ui/alert-dialog"
import { ErrorState } from "@/components/feedback/ErrorState"
import { listItem } from "@/components/motion/presets"
import { apiErrorMessage } from "@/lib/api"
import { PUBLIC_API_DOCS_PATH } from "@/lib/public-api/paths"
import type { ApiTokenDto } from "@/features/data-sources/types"
import { TOKEN_ENTITY_LABELS as ENTITY_LABELS } from "@/features/data-sources/components/TokenFields"
import { useApiTokens, useRevokeApiToken } from "../../hooks/useDataSources"
import { CreateTokenDialog } from "./CreateTokenDialog"

const day = (iso: string) => format(new Date(iso), "dd/MM/yyyy 'às' HH:mm", { locale: ptBR })

/**
 * Tokens da API de entrada da empresa: quem usa, o que pode enviar, último uso; gerar e revogar. Os
 * tokens do SISTEMA que alcançam a empresa aparecem só para leitura (quem revoga é o administrador).
 */
export function ApiTokensCard({ canManage }: { canManage: boolean }) {
    const tokens = useApiTokens()
    const revoke = useRevokeApiToken()
    const [creating, setCreating] = useState(false)
    const [revoking, setRevoking] = useState<ApiTokenDto | null>(null)

    return (
        <section className="rounded-md border bg-card p-4" aria-labelledby="api-entrada-title">
            <div className="flex flex-wrap items-start justify-between gap-2">
                <div>
                    <h2 id="api-entrada-title" className="text-sm font-semibold">
                        API de entrada
                    </h2>
                    <p className="mt-0.5 text-xs text-muted-foreground">Para o sistema da empresa enviar clientes, produtos e ofertas ao CRM.</p>
                </div>
                <div className="flex items-center gap-2">
                    <Button asChild type="button" size="sm" variant="ghost">
                        <a href={PUBLIC_API_DOCS_PATH} target="_blank" rel="noreferrer">
                            <ExternalLink className="mr-1.5 h-3.5 w-3.5" aria-hidden /> Documentação
                        </a>
                    </Button>
                    {canManage && (
                        <Button type="button" size="sm" onClick={() => setCreating(true)}>
                            <Plus className="mr-1.5 h-3.5 w-3.5" aria-hidden /> Gerar token
                        </Button>
                    )}
                </div>
            </div>
            <AnimatePresence mode="wait" initial={false}>
                {tokens.isLoading ? (
                    <motion.div key="loading" className="mt-3 space-y-2">
                        <Skeleton className="h-10 w-full" />
                    </motion.div>
                ) : tokens.isError ? (
                    <motion.div key="error" className="mt-3">
                        <ErrorState title="Não foi possível carregar os tokens" description={apiErrorMessage(tokens.error, "Tente novamente.")} onRetry={() => void tokens.refetch()} />
                    </motion.div>
                ) : (tokens.data ?? []).length === 0 ? (
                    <motion.p key="empty" className="mt-3 flex items-center gap-2 rounded-md border border-dashed p-3 text-xs text-muted-foreground">
                        <KeyRound className="h-4 w-4" aria-hidden /> Nenhum token. {canManage ? "Gere um para o sistema da empresa começar a enviar." : ""}
                    </motion.p>
                ) : (
                    <motion.ul key="list" className="mt-3 divide-y">
                        <AnimatePresence initial={false}>
                            {(tokens.data ?? []).map((token) => (
                                <motion.li key={token.id} variants={listItem} initial="hidden" animate="visible" exit="exit" className="flex flex-wrap items-center gap-3 py-2.5">
                                    <KeyRound className="h-4 w-4 shrink-0 text-primary" aria-hidden />
                                    <div className="min-w-0 flex-1">
                                        <p className="flex flex-wrap items-center gap-1.5 text-sm font-medium">
                                            {token.nome} <span className="font-mono text-xs text-muted-foreground">{token.prefixo}…</span>
                                            {token.sistema && (
                                                <span className="rounded-full bg-muted px-2 py-0.5 text-[10px] font-semibold text-muted-foreground" title="Gerado pelo administrador do sistema; só ele revoga">
                                                    Token do sistema
                                                </span>
                                            )}
                                        </p>
                                        <p className="text-xs text-muted-foreground">
                                            {token.entidades.map((entidade) => ENTITY_LABELS[entidade]).join(", ")} · {token.ultimoUsoEm ? `usado em ${day(token.ultimoUsoEm)}` : "ainda não usado"} · criado em {day(token.criadoEm)}
                                        </p>
                                    </div>
                                    {canManage && !token.sistema && (
                                        <Button type="button" size="sm" variant="ghost" className="text-destructive" onClick={() => setRevoking(token)}>
                                            Revogar
                                        </Button>
                                    )}
                                </motion.li>
                            ))}
                        </AnimatePresence>
                    </motion.ul>
                )}
            </AnimatePresence>

            <CreateTokenDialog open={creating} onOpenChange={setCreating} />
            <AlertDialog open={revoking !== null} onOpenChange={(open) => !open && setRevoking(null)}>
                <AlertDialogContent>
                    <AlertDialogHeader>
                        <AlertDialogTitle>Revogar o token “{revoking?.nome}”?</AlertDialogTitle>
                        <AlertDialogDescription>O sistema que usa este token deixa de enviar dados na hora. Não dá para desfazer: para voltar, gere um token novo.</AlertDialogDescription>
                    </AlertDialogHeader>
                    <AlertDialogFooter>
                        <AlertDialogCancel>Cancelar</AlertDialogCancel>
                        <AlertDialogAction
                            onClick={() => {
                                if (revoking) revoke.mutate(revoking.id)
                                setRevoking(null)
                            }}
                        >
                            Revogar
                        </AlertDialogAction>
                    </AlertDialogFooter>
                </AlertDialogContent>
            </AlertDialog>
        </section>
    )
}
