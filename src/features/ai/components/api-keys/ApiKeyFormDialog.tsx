"use client"

import { useForm } from "react-hook-form"
import { zodResolver } from "@hookform/resolvers/zod"
import { z } from "zod"
import { Button } from "@/components/zaturno/button"
import { Modal } from "@/components/zaturno/modal"
import { TextField } from "@/components/zaturno/text-field"
import { createAiApiKeySchema, replaceAiApiKeySecretSchema, type AiApiKeyDto, type AiApiKeyProviderId, type CreateAiApiKeyInput } from "../../api-keys"
import type { useAiApiKeyMutations } from "../../hooks/useAiApiKeys"

const FORM_ID = "ai-api-key-form"

/** Substituir: só o segredo é validado (o nome não aparece; o PATCH envia só `secret`). */
const REPLACE_FORM_SCHEMA = replaceAiApiKeySecretSchema.extend({ name: z.string() })

interface ApiKeyFormDialogProps {
    provider: AiApiKeyProviderId
    providerName: string
    /** `null` = nova chave; uma chave = substituir o segredo dela (renomear é em linha, no item). */
    target: AiApiKeyDto | null
    open: boolean
    onOpenChange: (open: boolean) => void
    mutations: ReturnType<typeof useAiApiKeyMutations>
}

/**
 * Nova chave (nome + segredo) ou "Substituir segredo" (só o segredo, mantendo nome, id e o consumo
 * agrupado), como no Opex.
 */
export function ApiKeyFormDialog({ providerName, target, open, onOpenChange, mutations }: ApiKeyFormDialogProps) {
    const pending = mutations.create.isPending || mutations.update.isPending
    return (
        <Modal
            open={open}
            onOpenChange={onOpenChange}
            title={target ? `Substituir o segredo de “${target.name}”` : `Adicionar chave do ${providerName}`}
            description={
                target
                    ? `O nome e o histórico de consumo continuam nesta chave.${target.active ? ` Ela está em uso: o ${providerName} passa a usar o novo segredo na hora.` : ""}`
                    : "Dê um nome que identifique a chave (ex.: conta, projeto ou pessoa). O segredo é guardado criptografado e nunca volta à tela. A primeira chave do provedor já entra em uso."
            }
            footer={
                <>
                    <Button onClick={() => onOpenChange(false)}>Cancelar</Button>
                    <Button type="submit" form={FORM_ID} appearance="primary" isLoading={pending}>
                        {target ? "Substituir segredo" : "Adicionar chave"}
                    </Button>
                </>
            }
        >
            {open && <ApiKeyForm target={target} onDone={() => onOpenChange(false)} mutations={mutations} />}
        </Modal>
    )
}

function ApiKeyForm({ target, onDone, mutations }: { target: AiApiKeyDto | null; onDone: () => void; mutations: ReturnType<typeof useAiApiKeyMutations> }) {
    const form = useForm<CreateAiApiKeyInput>({
        resolver: zodResolver(target ? REPLACE_FORM_SCHEMA : createAiApiKeySchema),
        defaultValues: { name: "", secret: "" },
        mode: "onChange",
    })
    const errors = form.formState.errors
    const submit = form.handleSubmit(async ({ name, secret }) => {
        const ok = target ? await mutations.update.mutateAsync({ id: target.id, input: { secret } }).catch(() => null) : await mutations.create.mutateAsync({ name, secret }).catch(() => null)
        if (ok) onDone()
    })
    return (
        <form
            id={FORM_ID}
            // Erro só do sistema (validação da tela), nunca o balão do navegador.
            noValidate
            // A página da integração já é um <form>: o envio daqui não pode chegar até ela (o React propaga pelo portal).
            onSubmit={(event) => {
                event.stopPropagation()
                void submit(event)
            }}
            className="space-y-4 pb-2"
        >
            {!target && <TextField id="ai-api-key-name" label="Nome da chave" autoComplete="off" placeholder="Conta principal" error={errors.name?.message} {...form.register("name")} />}
            <TextField
                id="ai-api-key-secret"
                label={target ? "Novo segredo" : "Segredo da chave"}
                type="password"
                autoComplete="new-password"
                placeholder="Cole a chave de API"
                error={errors.secret?.message}
                {...form.register("secret")}
            />
        </form>
    )
}
