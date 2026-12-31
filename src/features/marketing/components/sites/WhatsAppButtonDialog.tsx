"use client"

import { useState } from "react"
import { zodResolver } from "@hookform/resolvers/zod"
import { MessageCircle } from "lucide-react"
import { Controller, useForm, useWatch } from "react-hook-form"
import { toast } from "sonner"
import { FORM_GRID } from "@/components/crm/form-grid"
import { Alert } from "@/components/zaturno/alert"
import { Button } from "@/components/zaturno/button"
import { Modal } from "@/components/zaturno/modal"
import { Select } from "@/components/zaturno/select"
import { TextField } from "@/components/zaturno/text-field"
import { apiErrorMessage } from "@/lib/api"
import { applyServerFieldErrors } from "@/lib/forms/server-errors"
import { useCreateButton, useSiteOptions, useUpdateButton } from "../../hooks/useMarketingSites"
import { SAMPLE_REFERENCE } from "../../sites/constants"
import { buttonCreateSchema, type ButtonCreateData, type ButtonCreateInput } from "../../sites/schemas"
import type { MarketingSiteDto, WhatsAppButtonDto } from "../../sites/types"
import { composeMessage, whatsappLink } from "../../sites/utils/whatsapp-link"
import { WhatsAppButtonPreview } from "./WhatsAppButtonPreview"

/** Cadastro do botão de WhatsApp: onde está no site, o número de destino e a mensagem inicial. */
export function WhatsAppButtonDialog({ site, item, onClose }: { site: MarketingSiteDto; item: WhatsAppButtonDto | null; onClose: () => void }) {
    const options = useSiteOptions()
    const create = useCreateButton()
    const update = useUpdateButton()
    const form = useForm<ButtonCreateInput, unknown, ButtonCreateData>({
        resolver: zodResolver(buttonCreateSchema),
        mode: "onChange",
        defaultValues: { nome: item?.nome ?? "", identificador: item?.identificador ?? "", seletor: item?.seletor ?? "", whatsappNumberId: item?.whatsappNumberId ?? "", mensagem: item?.mensagem ?? "Olá! Gostaria de mais informações." },
    })
    // A versão é a dos valores que abriram o diálogo: a da lista muda por baixo.
    const [versao] = useState(item?.versao)
    const { errors, isDirty } = form.formState
    const [numberId, mensagem, identificador] = useWatch({ control: form.control, name: ["whatsappNumberId", "mensagem", "identificador"] })
    const numbers = options.data?.numeros ?? []
    const number = numbers.find((option) => option.id === numberId) ?? null
    const preview = composeMessage(mensagem ?? "", SAMPLE_REFERENCE)
    const pending = create.isPending || update.isPending

    const submit = form.handleSubmit(async ({ identificador: id, ...values }) => {
        try {
            if (item) await update.mutateAsync({ siteId: site.id, id: item.id, versao: versao!, ...values })
            else await create.mutateAsync({ siteId: site.id, identificador: id, ...values })
            toast.success(item ? "Botão atualizado" : "Botão cadastrado")
            onClose()
        } catch (error) {
            if (!applyServerFieldErrors(form.setError, error)) toast.error(apiErrorMessage(error, "Não foi possível salvar o botão."))
        }
    })

    return (
        <Modal
            open
            size="lg"
            onOpenChange={(open) => !open && !pending && onClose()}
            icon={MessageCircle}
            title={item ? `Editar ${item.nome}` : "Novo botão de WhatsApp"}
            description={`Link de WhatsApp que já existe em ${site.nome}.`}
            footer={
                <>
                    <Button type="button" disabled={pending} onClick={onClose}>
                        Cancelar
                    </Button>
                    <Button type="submit" form="marketing-button-form" appearance="primary" disabled={Boolean(item) && !isDirty} isLoading={pending}>
                        {item ? "Salvar botão" : "Cadastrar botão"}
                    </Button>
                </>
            }
        >
            <form id="marketing-button-form" className="space-y-5" noValidate onSubmit={(event) => void submit(event)}>
                <div className={FORM_GRID}>
                    <TextField label="Nome do botão" isRequired error={errors.nome?.message} {...form.register("nome")} />
                    <TextField label="Identificador" isRequired placeholder="orcamento" readOnly={Boolean(item)} helperText={item ? "Não muda depois do cadastro." : "Usado no código do site."} error={errors.identificador?.message} {...form.register("identificador")} />
                    <TextField label="Seletor do botão" placeholder="a.whatsapp" helperText={`Opcional. Vazio, marque o link com data-zaturno-whatsapp="${identificador || "orcamento"}".`} error={errors.seletor?.message} {...form.register("seletor")} />
                </div>
                <Controller
                    control={form.control}
                    name="whatsappNumberId"
                    render={({ field }) => (
                        <Select
                            label="Número de destino"
                            isRequired
                            isLoading={options.isLoading}
                            options={numbers.map(({ id, titulo, canal }) => ({ value: id, label: `${titulo} (${canal === "meta" ? "Meta API" : "WhatsApp Web"})` }))}
                            value={field.value}
                            onValueChange={field.onChange}
                            helperText="O mesmo número do link do site: o CRM não troca o destino."
                            error={errors.whatsappNumberId?.message}
                        />
                    )}
                />
                {number?.motivo && <Alert appearance="warning">{number.motivo}</Alert>}
                {options.isError && (
                    <Alert
                        appearance="danger"
                        actions={
                            <Button type="button" appearance="link" onClick={() => void options.refetch()}>
                                Tentar novamente
                            </Button>
                        }
                    >
                        Não foi possível carregar os números de WhatsApp.
                    </Alert>
                )}
                <TextField label="Mensagem inicial" helperText="Usada quando o link do site não tem texto. O texto que já existe no link é mantido." error={errors.mensagem?.message} {...form.register("mensagem")} />
                <WhatsAppButtonPreview mensagem={preview} link={number?.telefone ? whatsappLink(number.telefone, preview) : null} />
            </form>
        </Modal>
    )
}
