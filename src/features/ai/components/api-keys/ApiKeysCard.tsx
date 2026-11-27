"use client"

import { useState } from "react"
import { AnimatePresence, motion } from "framer-motion"
import { Info, KeyRound } from "lucide-react"
import { AnimatedNumber } from "@/components/motion/AnimatedNumber"
import { ACTIVE_ITEM_ROW_SKELETON_HEIGHT } from "@/components/crm/active-item-row"
import { Button } from "@/components/zaturno/button"
import { Card } from "@/components/zaturno/card"
import { Skeleton } from "@/components/zaturno/skeleton"
import { EmptyState } from "@/components/feedback/EmptyState"
import { ErrorState } from "@/components/feedback/ErrorState"
import { apiErrorMessage } from "@/lib/api"
import { cardMotion } from "@/features/integrations/components/detail/draft"
import { hasKeyBilling, type AiApiKeyDto, type AiApiKeyProviderId } from "../../api-keys"
import { useAiApiKeyMutations, useAiApiKeys, useAiApiKeysRealtime } from "../../hooks/useAiApiKeys"
import { ApiKeyBillingDialog } from "./ApiKeyBillingDialog"
import { ApiKeyFormDialog } from "./ApiKeyFormDialog"
import { ApiKeyItem } from "./ApiKeyItem"
import { RemoveApiKeyDialog } from "./RemoveApiKeyDialog"

/**
 * Chaveiro do provedor (aba Configuração, ZC-53, portado do Opex): várias chaves com nome e **várias em
 * uso** (rodízio a cada uso, com troca para a próxima quando uma falha). Com chaves cadastradas, sempre
 * fica ao menos uma em uso. O segredo nunca é exibido.
 */
export function ApiKeysCard({ provider, providerName, readOnly }: { provider: AiApiKeyProviderId; providerName: string; readOnly: boolean }) {
    const query = useAiApiKeys(provider)
    useAiApiKeysRealtime(provider)
    const mutations = useAiApiKeyMutations(provider)
    const [dialog, setDialog] = useState<{ open: boolean; target: AiApiKeyDto | null }>({ open: false, target: null })
    const [removing, setRemoving] = useState<AiApiKeyDto | null>(null)
    const [billing, setBilling] = useState<{ open: boolean; target: AiApiKeyDto | null }>({ open: false, target: null })
    const withBilling = hasKeyBilling(provider)
    const keys = query.data?.keys ?? []
    const activeCount = keys.filter((key) => key.active).length
    const add = () => setDialog({ open: true, target: null })

    return (
        <motion.div {...cardMotion}>
            <Card
                icon={<KeyRound />}
                title="Chaves de API"
                description="Cadastre várias chaves com nome e clique para pôr ou tirar cada uma de uso. Com mais de uma em uso, o CRM reveza as chaves a cada uso e, se uma falhar (recusada, sem saldo ou no limite), tenta a próxima. O segredo nunca é exibido."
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
                            <Skeleton shape="rect" height={ACTIVE_ITEM_ROW_SKELETON_HEIGHT} />
                            <Skeleton shape="rect" height={ACTIVE_ITEM_ROW_SKELETON_HEIGHT} />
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
                        <motion.div key="list" className="space-y-2" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }}>
                            <p className="text-body-small text-subtle" data-slot="keys-in-use" aria-live="polite">
                                <AnimatedNumber value={activeCount} /> de {keys.length} em uso
                            </p>
                            <ul className="space-y-2" aria-label={`Chaves de API do ${providerName}`}>
                                <AnimatePresence initial={false}>
                                    {keys.map((apiKey) => (
                                        <ApiKeyItem
                                            key={apiKey.id}
                                            apiKey={apiKey}
                                            isLastActive={apiKey.active && activeCount === 1}
                                            hasOthers={keys.length > 1}
                                            canEdit={!readOnly}
                                            mutations={mutations}
                                            onReplaceSecret={(target) => setDialog({ open: true, target })}
                                            onRemove={setRemoving}
                                            onEditBilling={withBilling ? (target) => setBilling({ open: true, target }) : undefined}
                                        />
                                    ))}
                                </AnimatePresence>
                            </ul>
                        </motion.div>
                    )}
                </AnimatePresence>
            </Card>
            <ApiKeyFormDialog provider={provider} providerName={providerName} target={dialog.target} open={dialog.open} onOpenChange={(open) => setDialog((current) => ({ ...current, open }))} mutations={mutations} />
            {withBilling ? <ApiKeyBillingDialog target={billing.target} open={billing.open} onOpenChange={(open) => setBilling((current) => ({ ...current, open }))} mutations={mutations} /> : null}
            <RemoveApiKeyDialog providerName={providerName} apiKey={removing} isOnlyKey={keys.length === 1} onOpenChange={(open) => !open && setRemoving(null)} onConfirm={(target) => mutations.remove.mutateAsync(target.id)} />
        </motion.div>
    )
}
