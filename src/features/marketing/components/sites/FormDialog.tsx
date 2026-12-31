"use client"

import { useState } from "react"
import { AnimatePresence, motion } from "framer-motion"
import { FileInput } from "lucide-react"
import { zodResolver } from "@hookform/resolvers/zod"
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
import { useCreateForm, useSiteOptions, useUpdateForm } from "../../hooks/useMarketingSites"
import { CONFIRMATION_HINTS, CONFIRMATION_LABELS, CONFIRMATION_MODES, FORM_FIELD_LABELS, FORM_FIELDS } from "../../sites/constants"
import { formCreateSchema, type FormCreateData, type FormCreateInput } from "../../sites/schemas"
import type { MarketingFormDto, MarketingSiteDto } from "../../sites/types"

const CONFIRMATION_OPTIONS = CONFIRMATION_MODES.map((value) => ({ value, label: CONFIRMATION_LABELS[value] }))
const VALUE_FIELD = {
    pagina_sucesso: { label: "Caminho da página de confirmação", placeholder: "/obrigado" },
    gtm: { label: "Nome do evento do dataLayer", placeholder: "formulario_enviado" },
} as const
const reveal = { initial: { opacity: 0, height: 0 }, animate: { opacity: 1, height: "auto" }, exit: { opacity: 0, height: 0 }, transition: { duration: 0.2 } }

/** Cadastro do formulário: identificação, confirmação, mapeamento e destino no funil. */
export function FormDialog({ site, item, onClose }: { site: MarketingSiteDto; item: MarketingFormDto | null; onClose: () => void }) {
    const options = useSiteOptions()
    const create = useCreateForm()
    const update = useUpdateForm()
    const form = useForm<FormCreateInput, unknown, FormCreateData>({
        resolver: zodResolver(formCreateSchema),
        mode: "onChange",
        defaultValues: {
            nome: item?.nome ?? "",
            identificador: item?.identificador ?? "",
            seletor: item?.seletor ?? "",
            confirmacao: item?.confirmacao ?? "evento",
            confirmacaoValor: item?.confirmacaoValor ?? "",
            mapeamento: item?.mapeamento ?? { nome: "", celular: "", telefone: "", email: "", cargo: "" },
            filialId: item?.filialId ?? null,
            etapa: item?.etapa ?? "",
        },
    })
    // A versão é a dos valores que abriram o diálogo: com a da lista, que muda por baixo, salvar desfaria a edição de outra pessoa.
    const [versao] = useState(item?.versao)
    const { errors, isDirty } = form.formState
    const confirmacao = useWatch({ control: form.control, name: "confirmacao" })
    const valueField = confirmacao === "pagina_sucesso" || confirmacao === "gtm" ? VALUE_FIELD[confirmacao] : null
    const branches = options.data?.filiais ?? []
    const pending = create.isPending || update.isPending

    const submit = form.handleSubmit(async ({ identificador, ...values }) => {
        try {
            if (item) await update.mutateAsync({ siteId: site.id, id: item.id, versao: versao!, ...values })
            else await create.mutateAsync({ siteId: site.id, identificador, ...values })
            toast.success(item ? "Formulário atualizado" : "Formulário cadastrado")
            onClose()
        } catch (error) {
            if (!applyServerFieldErrors(form.setError, error)) toast.error(apiErrorMessage(error, "Não foi possível salvar o formulário."))
        }
    })

    return (
        <Modal
            open
            size="lg"
            onOpenChange={(open) => !open && !pending && onClose()}
            icon={FileInput}
            title={item ? `Editar ${item.nome}` : "Novo formulário"}
            description={`Formulário que já existe em ${site.nome}.`}
            footer={
                <>
                    <Button type="button" disabled={pending} onClick={onClose}>
                        Cancelar
                    </Button>
                    <Button type="submit" form="marketing-form-form" appearance="primary" disabled={Boolean(item) && !isDirty} isLoading={pending}>
                        {item ? "Salvar formulário" : "Cadastrar formulário"}
                    </Button>
                </>
            }
        >
            <form id="marketing-form-form" className="space-y-5" noValidate onSubmit={(event) => void submit(event)}>
                <div className={FORM_GRID}>
                    <TextField label="Nome do formulário" isRequired error={errors.nome?.message} {...form.register("nome")} />
                    <TextField label="Identificador" isRequired placeholder="contato" readOnly={Boolean(item)} helperText={item ? "Não muda depois do cadastro." : "Usado no código do site."} error={errors.identificador?.message} {...form.register("identificador")} />
                    <TextField label="Seletor do formulário" placeholder="#form-contato" helperText="Opcional. Vazio, marque o formulário com data-zaturno-form." error={errors.seletor?.message} {...form.register("seletor")} />
                </div>
                <div className="space-y-4">
                    <Controller
                        control={form.control}
                        name="confirmacao"
                        render={({ field }) => (
                            <Select
                                label="Como o envio é confirmado"
                                isRequired
                                options={CONFIRMATION_OPTIONS}
                                value={field.value}
                                onValueChange={(value) => {
                                    field.onChange(value)
                                    form.setValue("confirmacaoValor", "", { shouldDirty: true })
                                    form.clearErrors("confirmacaoValor")
                                }}
                                helperText={CONFIRMATION_HINTS[confirmacao]}
                                error={errors.confirmacao?.message}
                            />
                        )}
                    />
                    <AnimatePresence initial={false}>
                        {valueField && (
                            <motion.div key={confirmacao} {...reveal}>
                                <TextField label={valueField.label} isRequired placeholder={valueField.placeholder} error={errors.confirmacaoValor?.message} {...form.register("confirmacaoValor")} />
                            </motion.div>
                        )}
                    </AnimatePresence>
                </div>
                <fieldset className="space-y-3">
                    <legend className="text-body font-bold">Campos do site</legend>
                    <p className="text-xs text-subtle">Informe o nome (ou id) de cada campo no formulário do site. Só com celular válido o envio vira oportunidade sozinho; sem ele, fica em Recebimentos com pendência.</p>
                    <div className={FORM_GRID}>
                        {FORM_FIELDS.map((field) => (
                            <TextField key={field} label={FORM_FIELD_LABELS[field]} error={errors.mapeamento?.[field]?.message} {...form.register(`mapeamento.${field}`)} />
                        ))}
                    </div>
                </fieldset>
                <div className={FORM_GRID}>
                    {branches.length > 0 && (
                        <Controller
                            control={form.control}
                            name="filialId"
                            render={({ field }) => <Select label="Filial de destino" isRequired options={branches.map(({ id, nome }) => ({ value: id, label: nome }))} value={field.value ?? ""} onValueChange={field.onChange} error={errors.filialId?.message} />}
                        />
                    )}
                    <Controller
                        control={form.control}
                        name="etapa"
                        render={({ field }) => (
                            <Select label="Coluna inicial do funil" isRequired isLoading={options.isLoading} options={(options.data?.etapas ?? []).map(({ id, nome }) => ({ value: id, label: nome }))} value={field.value} onValueChange={field.onChange} error={errors.etapa?.message} />
                        )}
                    />
                </div>
                {options.isError && (
                    <Alert
                        appearance="danger"
                        actions={
                            <Button type="button" appearance="link" onClick={() => void options.refetch()}>
                                Tentar novamente
                            </Button>
                        }
                    >
                        Não foi possível carregar as filiais e as colunas do funil.
                    </Alert>
                )}
            </form>
        </Modal>
    )
}
