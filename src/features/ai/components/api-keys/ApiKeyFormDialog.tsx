"use client"

import { useForm } from "react-hook-form"
import { zodResolver } from "@hookform/resolvers/zod"
import { Button } from "@/components/zaturno/button"
import { Modal } from "@/components/zaturno/modal"
import { TextField } from "@/components/zaturno/text-field"
import { aiApiKeyFormSchema, createAiApiKeySchema, type AiApiKeyDto, type AiApiKeyFormValues, type AiApiKeyProviderId } from "../../api-keys"
import type { useAiApiKeyMutations } from "../../hooks/useAiApiKeys"

const FORM_ID = "ai-api-key-form"

interface ApiKeyFormDialogProps {
    provider: AiApiKeyProviderId
    providerName: string
    /** Sem chave = adicionar; com chave = renomear e/ou substituir o segredo. */
    target: AiApiKeyDto | null
    open: boolean
    onOpenChange: (open: boolean) => void
    mutations: ReturnType<typeof useAiApiKeyMutations>
}

/** Adicionar uma chave (nome + segredo) ou editar uma existente (o segredo em branco é mantido). */
export function ApiKeyFormDialog({ providerName, target, open, onOpenChange, mutations }: ApiKeyFormDialogProps) {
    const pending = mutations.create.isPending || mutations.update.isPending
    return (
        <Modal
            open={open}
            onOpenChange={onOpenChange}
            title={target ? `Editar a chave “${target.name}”` : `Adicionar chave do ${providerName}`}
            description={target ? "Renomeie a chave ou cole um novo segredo. O segredo atual nunca é exibido; em branco, ele é mantido." : "Dê um nome que identifique a chave (ex.: conta, projeto ou pessoa). O segredo é guardado criptografado e nunca volta à tela."}
            footer={
                <>
                    <Button onClick={() => onOpenChange(false)}>Cancelar</Button>
                    <Button type="submit" form={FORM_ID} appearance="primary" isLoading={pending}>
                        {target ? "Salvar" : "Adicionar chave"}
                    </Button>
                </>
            }
        >
            {open && <ApiKeyForm target={target} onDone={() => onOpenChange(false)} mutations={mutations} />}
        </Modal>
    )
}

function ApiKeyForm({ target, onDone, mutations }: { target: AiApiKeyDto | null; onDone: () => void; mutations: ReturnType<typeof useAiApiKeyMutations> }) {
    const form = useForm<AiApiKeyFormValues>({
        resolver: zodResolver(target ? aiApiKeyFormSchema : createAiApiKeySchema),
        defaultValues: { name: target?.name ?? "", secret: "" },
        mode: "onChange",
    })
    const errors = form.formState.errors
    const submit = form.handleSubmit(async ({ name, secret }) => {
        const ok = target
            ? await mutations.update.mutateAsync({ id: target.id, input: { name, ...(secret.trim() ? { secret } : {}) } }).catch(() => null)
            : await mutations.create.mutateAsync({ name, secret }).catch(() => null)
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
            <TextField id="ai-api-key-name" label="Nome da chave" autoComplete="off" placeholder="Conta principal" error={errors.name?.message} {...form.register("name")} />
            <TextField
                id="ai-api-key-secret"
                label={target ? "Novo segredo (opcional)" : "Segredo da chave"}
                type="password"
                autoComplete="new-password"
                placeholder={target ? "Em branco mantém o segredo atual" : "Cole a chave de API"}
                error={errors.secret?.message}
                {...form.register("secret")}
            />
        </form>
    )
}
