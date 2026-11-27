"use client"

import { useState } from "react"
import { format } from "date-fns"
import { ptBR } from "date-fns/locale"
import { AnimatePresence, motion } from "framer-motion"
import { Receipt, RefreshCcw } from "lucide-react"
import { toast } from "sonner"
import { ActiveItemRow } from "@/components/crm/active-item-row"
import { InlineRenameField } from "@/components/crm/inline-rename-field"
import { IconButton } from "@/components/zaturno/button"
import { billingSummary } from "@/features/ai-billing/schemas"
import { renameAiApiKeySchema, type AiApiKeyDto } from "../../api-keys"
import type { useAiApiKeyMutations } from "../../hooks/useAiApiKeys"

export const LAST_ACTIVE_KEY_RULE_MESSAGE = "Esta é a única chave em uso: ponha outra chave em uso antes"

interface ApiKeyItemProps {
    apiKey: AiApiKeyDto
    /** É a única chave em uso: não sai de uso (nem é removida havendo outras cadastradas). */
    isLastActive: boolean
    /** Há outras chaves cadastradas. */
    hasOthers: boolean
    canEdit: boolean
    mutations: ReturnType<typeof useAiApiKeyMutations>
    onReplaceSecret: (apiKey: AiApiKeyDto) => void
    onRemove: (apiKey: AiApiKeyDto) => void
    /** Abre o plano de cobrança (ZC-63); sem ele, o provedor não tem plano (JEV) e o resumo não aparece. */
    onEditBilling?: (apiKey: AiApiKeyDto) => void
}

/**
 * Uma chave de API (portada do Opex, ZC-53, sem a chave principal): o clique no card põe ou tira a chave
 * do rodízio; a última em uso não sai de uso. Substituir o segredo, renomear (em linha) e remover (com
 * confirmação). Somente leitura: o card não é clicável e as ações não aparecem.
 */
export function ApiKeyItem({ apiKey, isLastActive, hasOthers, canEdit, mutations, onReplaceSecret, onRemove, onEditBilling }: ApiKeyItemProps) {
    const [renaming, setRenaming] = useState(false)
    const pending = mutations.toggle.isPending && mutations.toggle.variables?.id === apiKey.id

    const deactivate = () => {
        if (isLastActive) {
            toast.error(`${LAST_ACTIVE_KEY_RULE_MESSAGE} de tirar esta de uso`)
            return
        }
        mutations.toggle.mutate({ id: apiKey.id, selected: false })
    }

    const requestRemove = () => {
        if (isLastActive && hasOthers) {
            toast.error(`${LAST_ACTIVE_KEY_RULE_MESSAGE} de removê-la`)
            return
        }
        onRemove(apiKey)
    }

    return (
        <ActiveItemRow
            label={apiKey.name}
            sublabel={`Segredo definido · criada em ${format(new Date(apiKey.createdAt), "dd/MM/yyyy", { locale: ptBR })}`}
            active={apiKey.active}
            activatable={canEdit}
            activateLabel={`Usar a chave ${apiKey.name}`}
            deactivateLabel={`Tirar a chave ${apiKey.name} de uso`}
            activateDisabled={pending}
            onActivate={() => mutations.toggle.mutate({ id: apiKey.id, selected: true })}
            onDeactivate={deactivate}
            onRename={canEdit ? () => setRenaming(true) : undefined}
            onRemove={canEdit ? requestRemove : undefined}
            actions={
                canEdit ? (
                    <>
                        {onEditBilling ? <IconButton icon={Receipt} appearance="subtle" size="sm" label={`Plano de cobrança de ${apiKey.name}`} onClick={() => onEditBilling(apiKey)} /> : null}
                        <IconButton icon={RefreshCcw} appearance="subtle" size="sm" label={`Substituir o segredo de ${apiKey.name}`} onClick={() => onReplaceSecret(apiKey)} />
                    </>
                ) : null
            }
            editing={
                renaming ? (
                    <InlineRenameField
                        defaultValue={apiKey.name}
                        label="Nome da chave"
                        schema={renameAiApiKeySchema.shape.name}
                        pending={mutations.update.isPending}
                        onSave={(name) => mutations.update.mutateAsync({ id: apiKey.id, input: { name } }).then(() => true, () => false)}
                        onCancel={() => setRenaming(false)}
                    />
                ) : null
            }
        >
            {onEditBilling ? (
                <div className="mt-075 space-y-050" data-slot="key-billing">
                    <p className="text-body-small text-subtle">Plano: {billingSummary(apiKey.billing)}</p>
                    <AnimatePresence initial={false}>
                        {apiKey.billingNotices.map((notice) => (
                            <motion.p key={notice} role="note" initial={{ opacity: 0, height: 0 }} animate={{ opacity: 1, height: "auto" }} exit={{ opacity: 0, height: 0 }} transition={{ duration: 0.18 }} className="text-body-small text-subtle">
                                {notice}
                            </motion.p>
                        ))}
                    </AnimatePresence>
                </div>
            ) : null}
        </ActiveItemRow>
    )
}
