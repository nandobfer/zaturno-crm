"use client"

import { useState } from "react"
import { Controller, useForm } from "react-hook-form"
import { zodResolver } from "@hookform/resolvers/zod"
import { AnimatePresence, motion } from "framer-motion"
import { Button } from "@/components/zaturno/button"
import { FieldError, HelperMessage, Label } from "@/components/zaturno/field"
import { Modal } from "@/components/zaturno/modal"
import { TextField } from "@/components/zaturno/text-field"
import { MultiAutocomplete } from "@/components/crm/multi-autocomplete"
import { systemApiTokenInputSchema, type SystemApiTokenInput } from "@/features/data-sources/schemas"
import type { SystemApiTokenDto, SystemApiTokensDto } from "@/features/data-sources/types"
import { TokenEntitiesField, TokenReveal } from "@/features/data-sources/components/TokenFields"
import { useCreateSystemApiToken, useUpdateSystemApiToken } from "../../hooks/useSystemApiTokens"

const fade = { initial: { opacity: 0, y: 4 }, animate: { opacity: 1, y: 0 }, exit: { opacity: 0 }, transition: { duration: 0.18 } }
const FORM_ID = "system-token-form"

interface SystemTokenDialogProps {
    open: boolean
    onOpenChange: (open: boolean) => void
    empresas: SystemApiTokensDto["empresas"]
    /** Sem token = gerar. */
    token?: SystemApiTokenDto | null
}

/** Gerar (nome, o que envia, empresas; o valor aparece UMA vez) ou editar empresas e entidades. */
export function SystemTokenDialog({ open, onOpenChange, empresas, token = null }: SystemTokenDialogProps) {
    const create = useCreateSystemApiToken()
    const update = useUpdateSystemApiToken()
    const [generated, setGenerated] = useState<string | null>(null)
    // Cada abertura começa no formulário (o corpo do Modal remonta e o form volta aos valores iniciais).
    const [wasOpen, setWasOpen] = useState(open)
    if (open !== wasOpen) {
        setWasOpen(open)
        if (open) setGenerated(null)
    }
    const close = () => onOpenChange(false)
    const pending = create.isPending || update.isPending

    return (
        <Modal
            open={open}
            onOpenChange={onOpenChange}
            title={generated ? "Token do sistema gerado" : token ? `Editar o token “${token.nome}”` : "Gerar token do sistema"}
            description={
                generated
                    ? "Copie agora e guarde num lugar seguro: ele não aparece de novo. Se perder, revogue e gere outro."
                    : "Um sistema central envia dados para várias empresas com um token só. Em cada empresa, a fonte da entidade precisa ser “API de entrada”."
            }
            footer={
                generated ? (
                    <Button appearance="primary" onClick={close}>
                        Concluir
                    </Button>
                ) : (
                    <>
                        <Button onClick={close}>Cancelar</Button>
                        <Button type="submit" form={FORM_ID} appearance="primary" isLoading={pending}>
                            {token ? "Salvar" : "Gerar token"}
                        </Button>
                    </>
                )
            }
        >
            <AnimatePresence mode="wait" initial={false}>
                {generated ? (
                    <motion.div key="token" {...fade} className="space-y-4 pb-2">
                        <TokenReveal token={generated} scope="das empresas escolhidas" />
                    </motion.div>
                ) : (
                    <SystemTokenForm key="form" empresas={empresas} token={token} onClose={close} onGenerated={setGenerated} create={create} update={update} />
                )}
            </AnimatePresence>
        </Modal>
    )
}

interface SystemTokenFormProps {
    empresas: SystemApiTokensDto["empresas"]
    token: SystemApiTokenDto | null
    onClose: () => void
    onGenerated: (token: string) => void
    create: ReturnType<typeof useCreateSystemApiToken>
    update: ReturnType<typeof useUpdateSystemApiToken>
}

function SystemTokenForm({ empresas, token, onClose, onGenerated, create, update }: SystemTokenFormProps) {
    const form = useForm<SystemApiTokenInput>({
        resolver: zodResolver(systemApiTokenInputSchema),
        defaultValues: token ? { nome: token.nome, entidades: token.entidades, empresas: token.empresas.map((empresa) => empresa.id) } : { nome: "", entidades: ["clientes"], empresas: [] },
        mode: "onChange",
    })
    const errors = form.formState.errors
    const options = empresas.map((empresa) => ({ value: empresa.id, label: empresa.nome, description: empresa.slug }))

    const submit = form.handleSubmit(async (input) => {
        if (token) {
            if (await update.mutateAsync({ id: token.id, input: { empresas: input.empresas, entidades: input.entidades } }).catch(() => null)) onClose()
            return
        }
        const result = await create.mutateAsync(input).catch(() => null)
        if (result) onGenerated(result.token)
    })

    return (
        <motion.form
            id={FORM_ID}
            {...fade}
            // A página da integração já é um <form>: o envio daqui não pode chegar até ela (o React propaga pelo portal).
            onSubmit={(event) => {
                event.stopPropagation()
                void submit(event)
            }}
            className="space-y-4 pb-2"
        >
            <TextField
                id="system-token-nome"
                label="Nome (quem vai usar)"
                autoComplete="off"
                placeholder="ERP do grupo"
                disabled={Boolean(token)}
                error={errors.nome?.message}
                {...form.register("nome")}
            />
            <Controller
                control={form.control}
                name="entidades"
                render={({ field }) => <TokenEntitiesField value={field.value} onChange={field.onChange} error={errors.entidades?.message} />}
            />
            <div className="flex flex-col gap-050">
                <Label htmlFor="system-token-empresas">Empresas</Label>
                <Controller
                    control={form.control}
                    name="empresas"
                    render={({ field }) => (
                        <MultiAutocomplete id="system-token-empresas" options={options} value={field.value} onChange={field.onChange} placeholder="Buscar empresa…" emptyText="Nenhuma empresa encontrada" hideSelected aria-label="Empresas" />
                    )}
                />
                <FieldError id="system-token-empresas-error" error={errors.empresas?.message} />
            </div>
            <HelperMessage>Empresa nova não entra sozinha: para incluir, edite o token.</HelperMessage>
        </motion.form>
    )
}
