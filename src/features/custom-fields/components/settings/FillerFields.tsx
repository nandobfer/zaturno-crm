"use client"

import { Controller, useWatch, type UseFormReturn } from "react-hook-form"
import { AnimatePresence, motion } from "framer-motion"
import { Lock } from "lucide-react"
import { OptionTabs } from "@/components/crm/option-tabs"
import { Checkbox } from "@/components/zaturno/checkbox"
import type { SourceFieldColumn } from "@/features/data-sources/constants"
import type { CustomFieldFiller } from "../../constants"
import type { CustomFieldData, CustomFieldInput } from "../../schemas"
import type { CustomFieldDto } from "../../types"
import { Field } from "@/components/crm/field"

interface FillerFieldsProps {
    form: UseFormReturn<CustomFieldInput, unknown, CustomFieldData>
    source: { nome: string; colunas: SourceFieldColumn[] } | null
    field?: CustomFieldDto
}

const reveal = { initial: { opacity: 0, height: 0 }, animate: { opacity: 1, height: "auto" }, exit: { opacity: 0, height: 0 }, transition: { duration: 0.2 } }

/**
 * Quem preenche o campo. Campo ligado a uma coluna da fonte (ligar/desligar em "Dados do {fonte}")
 * só mostra de onde vem. "A fonte" como opção só existe quando a fonte manda pela chave (API de
 * entrada, sem colunas prontas); conector com colunas usa a seção própria.
 */
export function FillerFields({ form, source, field }: FillerFieldsProps) {
    const preenchidoPor = useWatch({ control: form.control, name: "preenchidoPor" }) as CustomFieldFiller
    const column = field?.colunaFonte ? source?.colunas.find((item) => item.coluna === field.colunaFonte) : undefined

    if (field?.colunaFonte) {
        return (
            <p className="flex items-start gap-2 rounded-md border bg-muted/40 px-3 py-2 text-xs text-muted-foreground">
                <Lock className="mt-0.5 h-3.5 w-3.5 shrink-0" aria-hidden />
                Vem do {source?.nome ?? "sistema de origem"} ({column?.rotulo ?? field.colunaFonte}), travado nos clientes da fonte. Para tirar da ficha, desligue em &quot;Dados do {source?.nome ?? "sistema"}&quot;.
            </p>
        )
    }

    const sourceByKey = source && source.colunas.length === 0
    const canChooseSource = sourceByKey || field?.preenchidoPor === "fonte"
    return (
        <>
            {canChooseSource && (
                <Field label="Quem preenche" id="cf-preenchido">
                    <Controller
                        control={form.control}
                        name="preenchidoPor"
                        render={({ field: input }) => (
                            <OptionTabs
                                id="cf-preenchido"
                                aria-label="Quem preenche"
                                size="md"
                                value={input.value ?? "usuarios"}
                                onChange={input.onChange}
                                options={[
                                    { value: "usuarios", label: "As pessoas (cadastro e planilha)" },
                                    { value: "fonte", label: `A fonte (${source?.nome ?? "sem fonte dos clientes"})`, disabled: !source },
                                ]}
                            />
                        )}
                    />
                    <p className="text-xs text-muted-foreground">
                        {preenchidoPor === "fonte"
                            ? `O ${source?.nome ?? "sistema de origem"} manda o valor pela chave do campo; nos clientes que vieram dele fica travado.`
                            : "Preenchido na ficha, no cadastro e pela planilha. A fonte nunca mexe neste campo."}
                    </p>
                </Field>
            )}

            <AnimatePresence initial={false}>
                {preenchidoPor === "usuarios" && (
                    <motion.div key="obrigatorio" {...reveal} className="overflow-hidden">
                        <RequiredFieldSwitch form={form} subject="cliente" />
                    </motion.div>
                )}
            </AnimatePresence>
        </>
    )
}

/** "Obrigatório no cadastro": exigido só na tela (planilha e API não exigem). Vale ao salvar: checkbox. */
export function RequiredFieldSwitch({ form, subject }: { form: UseFormReturn<CustomFieldInput, unknown, CustomFieldData>; subject: "cliente" | "produto" }) {
    return (
        <Controller
            control={form.control}
            name="obrigatorio"
            render={({ field: input }) => (
                <Checkbox
                    id="cf-obrigatorio"
                    className="rounded-md border border-default p-3"
                    label="Obrigatório no cadastro"
                    helperText={`Exigido ao cadastrar e editar o ${subject} na tela (planilha e API não exigem).`}
                    checked={Boolean(input.value)}
                    onCheckedChange={(checked) => input.onChange(checked === true)}
                />
            )}
        />
    )
}

/** "Interno" (só atributo do produto): o valor nunca vai ao Agente Vendedor (ex.: custo). */
export function InternalFieldSwitch({ form }: { form: UseFormReturn<CustomFieldInput, unknown, CustomFieldData> }) {
    return (
        <Controller
            control={form.control}
            name="interno"
            render={({ field: input }) => (
                <Checkbox
                    id="cf-interno"
                    className="rounded-md border border-default p-3"
                    label={
                        <span className="inline-flex items-center gap-1.5">
                            <Lock className="h-3.5 w-3.5 text-subtle" aria-hidden /> Interno
                        </span>
                    }
                    helperText="Atributo interno (ex.: custo) nunca é enviado ao Agente Atendente nem a outro serviço de IA."
                    checked={Boolean(input.value)}
                    onCheckedChange={(checked) => input.onChange(checked === true)}
                />
            )}
        />
    )
}
