"use client"

import { useEffect, useState } from "react"
import { Controller, useForm, useWatch } from "react-hook-form"
import { zodResolver } from "@hookform/resolvers/zod"
import { AnimatePresence, motion } from "framer-motion"
import { toast } from "sonner"
import { Alert } from "@/components/zaturno/alert"
import { Button } from "@/components/zaturno/button"
import { Modal } from "@/components/zaturno/modal"
import { Select } from "@/components/zaturno/select"
import { TextArea } from "@/components/zaturno/textarea"
import { TextField } from "@/components/zaturno/text-field"
import { FORM_GRID } from "@/components/crm/form-grid"
import { apiErrorCode, apiErrorMessage } from "@/lib/api"
import { CUSTOM_FIELD_LIMITS, CUSTOM_FIELD_TYPES, DEFAULT_DECIMALS, DEFAULT_PRESENTATION, DEFAULT_USES, CUSTOM_FIELD_TYPE_LABEL, LIST_TYPES, type CustomFieldEntity, type CustomFieldType } from "../../constants"
import { customFieldInputSchema, customFieldKeyFromLabel, type CustomFieldData, type CustomFieldInput } from "../../schemas"
import type { CustomFieldDto } from "../../types"
import { useCreateCustomField, useUpdateCustomField } from "../../hooks/useCustomFields"
import { CustomFieldOptionsField } from "./CustomFieldOptionsField"
import { DecimalsField } from "./DecimalsField"
import { FillerFields, InternalFieldSwitch, RequiredFieldSwitch } from "./FillerFields"
import { PresentationFields } from "./PresentationFields"
import { UsageFields } from "./UsageFields"
import type { SourceFieldColumn } from "@/features/data-sources/constants"

const FORM_ID = "custom-field-form"

const TYPE_OPTIONS = CUSTOM_FIELD_TYPES.map((type) => ({ value: type, label: CUSTOM_FIELD_TYPE_LABEL[type] }))

const EMPTY: CustomFieldInput = { entidade: "clientes", rotulo: "", chave: "", descricao: "", tipo: "texto", opcoes: [], casasDecimais: DEFAULT_DECIMALS, preenchidoPor: "usuarios", colunaFonte: null, obrigatorio: false, interno: false, grupo: "", apresentacao: DEFAULT_PRESENTATION, usos: DEFAULT_USES }

interface CustomFieldFormDialogProps {
    open: boolean
    onOpenChange: (open: boolean) => void
    /** Campo em edição; ausente = novo campo. */
    field?: CustomFieldDto
    /** Fonte dona dos clientes e as colunas dela; sem fonte, "preenchido pela fonte" fica indisponível. */
    source: { nome: string; colunas: SourceFieldColumn[] } | null
    /** Produto: preenchido só pelas pessoas, sem destaque na ficha nem uso na lista de clientes. */
    entidade?: CustomFieldEntity
}

const COPY = {
    cliente: { title: "Novo campo do cliente", description: "O campo aparece na ficha e no cadastro dos clientes desta empresa.", placeholder: "Ex.: Categoria do cliente", grupo: "Ex.: Frota" },
    produto: { title: "Novo atributo do produto", description: "O atributo aparece no cadastro, na lista (coluna e filtro), na planilha e na fonte de dados dos produtos desta empresa.", placeholder: "Ex.: Medida", grupo: "Ex.: Dados técnicos" },
} as const

/**
 * Criar e editar um campo personalizado do cliente (mesmo schema da API). Chave e tipo só na
 * criação: depois ficam travados (os valores gravados dependem deles). Opções só crescem.
 */
export function CustomFieldFormDialog({ open, onOpenChange, field, source, entidade = "clientes" }: CustomFieldFormDialogProps) {
    const isEdit = field !== undefined
    const isProduct = entidade === "produtos"
    const copy = COPY[isProduct ? "produto" : "cliente"]
    const create = useCreateCustomField(entidade)
    const update = useUpdateCustomField(entidade)
    const [keyTouched, setKeyTouched] = useState(false)
    const form = useForm<CustomFieldInput, unknown, CustomFieldData>({ resolver: zodResolver(customFieldInputSchema), defaultValues: EMPTY, mode: "onChange" })
    const { errors, isDirty } = form.formState
    const tipo = useWatch({ control: form.control, name: "tipo" }) as CustomFieldType
    const isList = LIST_TYPES.includes(tipo)
    const isPending = create.isPending || update.isPending
    const existingOptions = field?.opcoes ?? []

    useEffect(() => {
        if (!open) return
        const timer = setTimeout(() => setKeyTouched(false), 0)
        form.reset(field ? { entidade: field.entidade, rotulo: field.rotulo, chave: field.chave, descricao: field.descricao, tipo: field.tipo, opcoes: field.opcoes, casasDecimais: field.casasDecimais ?? DEFAULT_DECIMALS, preenchidoPor: field.preenchidoPor, colunaFonte: field.colunaFonte, obrigatorio: field.obrigatorio, interno: field.interno, grupo: field.grupo, apresentacao: field.apresentacao, usos: field.usos } : { ...EMPTY, entidade })
        return () => clearTimeout(timer)
    }, [open, field, form, entidade])

    const submit = form.handleSubmit(async (data) => {
        try {
            if (field) {
                await update.mutateAsync({
                    id: field.id,
                    input: { rotulo: data.rotulo, descricao: data.descricao, grupo: data.grupo, preenchidoPor: data.preenchidoPor, colunaFonte: data.colunaFonte, obrigatorio: data.obrigatorio, apresentacao: data.apresentacao, usos: data.usos, ...(isProduct ? { interno: data.interno } : {}), ...(isList ? { opcoes: data.opcoes } : {}), ...(data.casasDecimais ? { casasDecimais: data.casasDecimais } : {}) },
                })
                toast.success(`Campo "${data.rotulo}" atualizado.`)
            } else {
                await create.mutateAsync(data)
            }
            onOpenChange(false)
        } catch (error) {
            const code = apiErrorCode(error)
            if (code === "CUSTOM_FIELD_KEY_TAKEN") form.setError("chave", { message: apiErrorMessage(error) })
            else if (code?.startsWith("SOURCE_COLUMN")) form.setError("colunaFonte", { message: apiErrorMessage(error) })
            else toast.error(apiErrorMessage(error, "Não foi possível salvar o campo."))
        }
    })

    return (
        <Modal
            open={open}
            onOpenChange={onOpenChange}
            icon={isEdit ? "pencil" : "plus"}
            title={isEdit ? (isProduct ? "Editar atributo" : "Editar campo") : copy.title}
            description={copy.description}
            footer={
                <>
                    <Button onClick={() => onOpenChange(false)} disabled={isPending}>
                        Cancelar
                    </Button>
                    {/* O rodapé do Modal fica fora do <form>: o envio liga pelo atributo form. */}
                    <Button type="submit" form={FORM_ID} appearance="primary" isLoading={isPending} disabled={isEdit && !isDirty}>
                        {isEdit ? "Salvar alterações" : "Criar campo"}
                    </Button>
                </>
            }
        >
            <form id={FORM_ID} onSubmit={submit} className="space-y-4 pb-2" noValidate>
                <div className={FORM_GRID}>
                    <TextField
                        id="cf-rotulo"
                        label="Nome do campo"
                        error={errors.rotulo?.message}
                        {...form.register("rotulo", {
                            onChange: (event) => {
                                if (!isEdit && !keyTouched) form.setValue("chave", customFieldKeyFromLabel(event.target.value), { shouldValidate: true })
                            },
                        })}
                        placeholder={copy.placeholder}
                        maxLength={CUSTOM_FIELD_LIMITS.rotulo}
                    />
                    <TextField
                        id="cf-chave"
                        label="Chave"
                        error={errors.chave?.message}
                        helperText={isEdit ? "A chave não muda depois de criada." : "Usada pela API, pela planilha e pelos templates."}
                        {...form.register("chave", { onChange: () => setKeyTouched(true) })}
                        disabled={isEdit}
                        inputClassName="font-mono"
                    />
                    <Controller
                        control={form.control}
                        name="tipo"
                        render={({ field: input }) => (
                            <Select id="cf-tipo" label="Tipo" options={TYPE_OPTIONS} value={input.value} onValueChange={input.onChange} disabled={isEdit} error={errors.tipo?.message} helperText={isEdit ? "O tipo não muda depois de criado." : undefined} />
                        )}
                    />
                    <TextField id="cf-grupo" label={isProduct ? "Grupo no cadastro" : "Grupo na ficha"} error={errors.grupo?.message} helperText="Opcional: campos do mesmo grupo ficam juntos." {...form.register("grupo")} placeholder={copy.grupo} maxLength={CUSTOM_FIELD_LIMITS.grupo} />
                </div>

                <AnimatePresence initial={false}>
                    {isList && (
                        <motion.div key="opcoes" initial={{ opacity: 0, height: 0 }} animate={{ opacity: 1, height: "auto" }} exit={{ opacity: 0, height: 0 }} transition={{ duration: 0.2 }} className="overflow-hidden">
                            <Controller
                                control={form.control}
                                name="opcoes"
                                render={({ field: input }) => (
                                    <CustomFieldOptionsField value={input.value ?? []} onChange={input.onChange} existing={existingOptions} error={errors.opcoes?.message ?? errors.opcoes?.root?.message} />
                                )}
                            />
                        </motion.div>
                    )}
                    {tipo === "numero" && (
                        <motion.div key="casas-decimais" initial={{ opacity: 0, height: 0 }} animate={{ opacity: 1, height: "auto" }} exit={{ opacity: 0, height: 0 }} transition={{ duration: 0.2 }} className="overflow-hidden">
                            <DecimalsField form={form} />
                        </motion.div>
                    )}
                </AnimatePresence>

                {isProduct ? (
                    <>
                        <RequiredFieldSwitch form={form} subject="produto" />
                        <InternalFieldSwitch form={form} />
                        <UsageFields form={form} subject="produtos" entidade={entidade} />
                    </>
                ) : (
                    <>
                        <FillerFields form={form} source={source} field={field} />
                        <PresentationFields form={form} />
                        <UsageFields form={form} entidade={entidade} />
                    </>
                )}

                <TextArea id="cf-descricao" label="Descrição" rows={2} error={errors.descricao?.message} helperText="Opcional: aparece como dica no cadastro." {...form.register("descricao")} maxLength={CUSTOM_FIELD_LIMITS.descricao} />

                <Alert appearance="warning">
                    Não crie campo para dado pessoal sensível (saúde, religião, documento de terceiros). Dado pessoal só com finalidade clara e base legal da empresa (LGPD).
                </Alert>
            </form>
        </Modal>
    )
}
