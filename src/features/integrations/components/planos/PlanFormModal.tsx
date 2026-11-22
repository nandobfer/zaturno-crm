"use client"

import { useEffect } from "react"
import { Controller, useForm, useWatch } from "react-hook-form"
import { zodResolver } from "@hookform/resolvers/zod"
import { Button } from "@/components/zaturno/button"
import { Modal } from "@/components/zaturno/modal"
import { Switch } from "@/components/zaturno/switch"
import { TextArea } from "@/components/zaturno/textarea"
import { TextField } from "@/components/zaturno/text-field"
import { Field } from "@/components/crm/field"
import { FORM_GRID } from "@/components/crm/form-grid"
import { MoneyInput } from "@/components/crm/money-input"
import { PLAN_AUDIENCE_MAX, PLAN_NAME_MAX } from "@/features/plans/constants"
import { planSchema, type PlanInput } from "@/features/plans/schemas"
import { PlanAnnualPriceFields } from "./PlanAnnualPriceFields"
import { PlanBenefitsField } from "./PlanBenefitsField"
import type { BenefitErrors } from "./PlanBenefitRow"

interface PlanFormModalProps {
    /** Plano em edição (novo: `isNew`); `null` fecha. */
    plan: PlanInput | null
    isNew: boolean
    /** O plano já é o padrão salvo na lista (não pode deixar de ser por aqui, só marcando outro). */
    isCurrentDefault: boolean
    onClose: () => void
    onSubmit: (plan: PlanInput) => void
}

/** Cadastro e edição de um plano (o salvar da lista é que grava). */
export function PlanFormModal({ plan, isNew, isCurrentDefault, onClose, onSubmit }: PlanFormModalProps) {
    const form = useForm<PlanInput>({ resolver: zodResolver(planSchema), defaultValues: plan ?? undefined, mode: "onChange" })
    const { errors } = form.formState
    useEffect(() => {
        if (plan) form.reset(plan)
    }, [plan, form])

    const submit = form.handleSubmit((values) => onSubmit(values))
    const [padrao, precoAnualMensal, precoAnualTotal] = useWatch({ control: form.control, name: ["padrao", "precoAnualMensal", "precoAnualTotal"] })

    return (
        <Modal
            open={plan !== null}
            onOpenChange={(open) => !open && onClose()}
            size="lg"
            icon={isNew ? "plus" : "pencil"}
            title={isNew ? "Novo plano" : "Editar plano"}
            footer={
                <>
                    <Button type="button" onClick={onClose}>
                        Cancelar
                    </Button>
                    <Button type="submit" form="plan-form" appearance="primary">
                        {isNew ? "Adicionar" : "Aplicar"}
                    </Button>
                </>
            }
        >
            {/* O modal abre num portal, mas o evento de envio sobe pela árvore do React até o formulário da integração: para aqui. */}
            <form
                id="plan-form"
                onSubmit={(event) => {
                    event.stopPropagation()
                    void submit(event)
                }}
                noValidate
                className="flex flex-col gap-300"
                aria-label={isNew ? "Novo plano" : "Editar plano"}
            >
                <div className={FORM_GRID}>
                    <TextField id="plan-nome" label="Nome" isRequired maxLength={PLAN_NAME_MAX} placeholder="Ex.: Profissional" error={errors.nome?.message} {...form.register("nome")} />
                    <Field id="plan-preco-mensal" label="Preço mensal" required error={errors.precoMensal?.message}>
                        <Controller
                            control={form.control}
                            name="precoMensal"
                            render={({ field }) => <MoneyInput id="plan-preco-mensal" ref={field.ref} value={field.value} onChange={field.onChange} onBlur={field.onBlur} />}
                        />
                    </Field>
                </div>
                <PlanAnnualPriceFields
                    monthly={precoAnualMensal}
                    total={precoAnualTotal}
                    monthlyError={errors.precoAnualMensal?.message}
                    totalError={errors.precoAnualTotal?.message}
                    onChange={(value) => {
                        form.setValue("precoAnualMensal", value.precoAnualMensal, { shouldValidate: true, shouldDirty: true })
                        form.setValue("precoAnualTotal", value.precoAnualTotal, { shouldValidate: true, shouldDirty: true })
                    }}
                />
                <TextArea id="plan-publico" label="Para quem serve" rows={2} maxLength={PLAN_AUDIENCE_MAX} placeholder="Ex.: Para equipes que estão começando a vender pelo WhatsApp" error={errors.publico?.message} {...form.register("publico")} />
                <Controller
                    control={form.control}
                    name="beneficios"
                    render={({ field }) => (
                        <PlanBenefitsField
                            value={field.value ?? []}
                            onChange={field.onChange}
                            errors={Array.isArray(errors.beneficios) ? (errors.beneficios as Array<BenefitErrors | undefined>) : undefined}
                            error={Array.isArray(errors.beneficios) ? undefined : errors.beneficios?.message}
                        />
                    )}
                />
                <div className={FORM_GRID}>
                    <Controller
                        control={form.control}
                        name="padrao"
                        render={({ field }) => (
                            <Switch
                                id="plan-padrao"
                                label="Plano padrão"
                                helperText={isCurrentDefault ? "Este é o plano padrão. Para trocar, marque outro plano como padrão." : "Vale para toda empresa sem plano escolhido. Marcar este tira dos outros."}
                                checked={field.value}
                                disabled={isCurrentDefault}
                                onCheckedChange={(checked) => {
                                    field.onChange(checked)
                                    if (checked) form.setValue("ativo", true, { shouldValidate: true })
                                }}
                            />
                        )}
                    />
                    <Controller
                        control={form.control}
                        name="destaque"
                        render={({ field }) => <Switch id="plan-destaque" label={'Selo "Mais escolhido"'} helperText="Só um plano fica com o selo: marcar este tira dos outros." checked={field.value} onCheckedChange={field.onChange} />}
                    />
                    <Controller
                        control={form.control}
                        name="ativo"
                        render={({ field }) => (
                            <Switch
                                id="plan-ativo"
                                label="Ativo"
                                helperText={padrao ? "O plano padrão precisa ficar ativo." : "Só os planos ativos aparecem na página inicial."}
                                checked={field.value}
                                disabled={padrao}
                                error={errors.ativo?.message}
                                onCheckedChange={field.onChange}
                            />
                        )}
                    />
                </div>
            </form>
        </Modal>
    )
}
