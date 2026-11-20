"use client"

import { useState } from "react"
import { AnimatePresence, motion } from "framer-motion"
import { Info, KeyRound } from "lucide-react"
import { Button } from "@/components/zaturno/button"
import { Card } from "@/components/zaturno/card"
import { ConfirmDialog } from "@/components/zaturno/confirm-dialog"
import { Skeleton } from "@/components/zaturno/skeleton"
import { EmptyState } from "@/components/feedback/EmptyState"
import { ErrorState } from "@/components/feedback/ErrorState"
import { apiErrorMessage } from "@/lib/api"
import { cardMotion } from "@/features/integrations/components/detail/draft"
import type { AiApiKeyDto, AiApiKeyProviderId } from "../../api-keys"
import { useAiApiKeyMutations, useAiApiKeys, useAiApiKeysRealtime } from "../../hooks/useAiApiKeys"
import { ApiKeyFormDialog } from "./ApiKeyFormDialog"
import { ApiKeyItem } from "./ApiKeyItem"

/**
 * Chaveiro do provedor (aba Configuração): várias chaves com nome e **uma em uso**. Só a chave em uso
 * é usada pelos usos de IA, pela lista de modelos e pelo teste do provedor; o segredo nunca é exibido.
 */
export function ApiKeysCard({ provider, providerName, readOnly }: { provider: AiApiKeyProviderId; providerName: string; readOnly: boolean }) {
    const query = useAiApiKeys(provider)
    useAiApiKeysRealtime(provider)
    const mutations = useAiApiKeyMutations(provider)
    const [dialog, setDialog] = useState<{ open: boolean; target: AiApiKeyDto | null }>({ open: false, target: null })
    const [removing, setRemoving] = useState<AiApiKeyDto | null>(null)
    const keys = query.data?.keys ?? []
    const add = () => setDialog({ open: true, target: null })

    return (
        <motion.div {...cardMotion}>
            <Card
                icon={<KeyRound />}
                title="Chaves de API"
                description={`Cadastre várias chaves com nome e escolha qual o ${providerName} usa. Só a chave em uso é usada pelo CRM; o segredo nunca é exibido.`}
                actions={
                    !readOnly && (
                        <Button type="button" size="sm" appearance="primary" iconBefore="plus" onClick={add} disabled={!query.data}>
                            Adicionar chave
                        </Button>
                    )
                }
            >
                <AnimatePresence mode="wait" initial={false}>
                    {query.isLoading ? (
                        <motion.div key="loading" className="space-y-2" role="status" aria-label="Carregando chaves de API">
                            <Skeleton shape="rect" height="3rem" />
                            <Skeleton shape="rect" height="3rem" />
                        </motion.div>
                    ) : query.isError ? (
                        <motion.div key="error">
                            <ErrorState title="Não foi possível carregar as chaves" description={apiErrorMessage(query.error, "Tente novamente.")} onRetry={() => void query.refetch()} />
                        </motion.div>
                    ) : keys.length === 0 ? (
                        <motion.div key="empty" className="space-y-3" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }}>
                            {query.data?.usingEnvKey && (
                                <p role="note" className="flex items-start gap-2 rounded-md border border-dashed border-default p-3 text-xs text-subtle">
                                    <Info className="mt-0.5 h-3.5 w-3.5 shrink-0" aria-hidden />O {providerName} está usando a chave do arquivo .env do servidor. Cadastre uma chave aqui para gerenciá-la pelo chaveiro.
                                </p>
                            )}
                            <EmptyState
                                icon={KeyRound}
                                title="Nenhuma chave de API"
                                description={query.data?.usingEnvKey ? "Ao cadastrar a primeira chave, ela passa a ser a usada." : `Sem chave em uso o ${providerName} fica "Não configurado".`}
                                {...(!readOnly ? { actionLabel: "Adicionar chave", onAction: add } : {})}
                            />
                        </motion.div>
                    ) : (
                        <motion.ul key="list" className="divide-y divide-default" aria-label={`Chaves de API do ${providerName}`}>
                            <AnimatePresence initial={false}>
                                {keys.map((apiKey) => (
                                    <ApiKeyItem
                                        key={apiKey.id}
                                        apiKey={apiKey}
                                        hasOthers={keys.length > 1}
                                        canEdit={!readOnly}
                                        onUse={() => mutations.activate.mutate(apiKey.id)}
                                        onEdit={() => setDialog({ open: true, target: apiKey })}
                                        onRemove={() => setRemoving(apiKey)}
                                    />
                                ))}
                            </AnimatePresence>
                        </motion.ul>
                    )}
                </AnimatePresence>
            </Card>
            <ApiKeyFormDialog provider={provider} providerName={providerName} target={dialog.target} open={dialog.open} onOpenChange={(open) => setDialog((current) => ({ ...current, open }))} mutations={mutations} />
            <ConfirmDialog
                open={removing !== null}
                onOpenChange={(open) => !open && setRemoving(null)}
                title={`Remover a chave “${removing?.name}”?`}
                description={
                    removing?.active
                        ? `É a única chave do ${providerName}: sem ela, o provedor volta à chave do .env (se houver) ou fica "Não configurado". O segredo é apagado e não dá para desfazer.`
                        : "O segredo é apagado e não dá para desfazer. O consumo já registrado continua no histórico, como chave removida."
                }
                confirmLabel="Remover chave"
                onConfirm={async () => {
                    if (removing) await mutations.remove.mutateAsync(removing.id)
                    setRemoving(null)
                }}
            />
        </motion.div>
    )
}
