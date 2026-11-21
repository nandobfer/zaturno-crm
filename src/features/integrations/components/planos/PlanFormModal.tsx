"use client"

import { useEffect } from "react"
import { Controller, useForm } from "react-hook-form"
import { zodResolver } from "@hookform/resolvers/zod"
import { Button } from "@/components/zaturno/button"
import { Modal } from "@/components/zaturno/modal"
import { Switch } from "@/components/zaturno/switch"
import { TextArea } from "@/components/zaturno/textarea"
import { TextField } from "@/components/zaturno/text-field"
import { Field } from "@/components/crm/field"
import { FORM_GRID } from "@/components/crm/form-grid"
import { MoneyInput } from "@/components/crm/money-input"
import { OptionTabs } from "@/components/crm/option-tabs"
import { PLAN_AUDIENCE_MAX, PLAN_NAME_MAX, PLAN_PERIOD_LABELS, PLAN_PERIODS } from "@/features/plans/constants"
import { planSchema, type PlanInput } from "@/features/plans/schemas"
import { PlanBenefitsField } from "./PlanBenefitsField"

interface PlanFormModalProps {
    /** Plano em edição (novo: `isNew`); `null` fecha. */
    plan: PlanInput | null
    isNew: boolean
    onClose: () => void
    onSubmit: (plan: PlanInput) => void
}

/** Cadastro e edição de um plano (o salvar da lista é que grava). */
export function PlanFormModal({ plan, isNew, onClose, onSubmit }: PlanFormModalProps) {
    const form = useForm<PlanInput>({ resolver: zodResolver(planSchema), defaultValues: plan ?? undefined, mode: "onChange" })
    const { errors } = form.formState
    useEffect(() => {
        if (plan) form.reset(plan)
    }, [plan, form])

    const submit = form.handleSubmit((values) => onSubmit(values))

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
                noValidate className="flex flex-col gap-300" aria-label={isNew ? "Novo plano" : "Editar plano"}>
                <div className={FORM_GRID}>
                    <TextField id="plan-nome" label="Nome" isRequired maxLength={PLAN_NAME_MAX} placeholder="Ex.: Profissional" error={errors.nome?.message} {...form.register("nome")} />
                    <Field id="plan-preco" label="Preço" required error={errors.preco?.message}>
                        <Controller control={form.control} name="preco" render={({ field }) => <MoneyInput id="plan-preco" ref={field.ref} value={field.value} onChange={field.onChange} onBlur={field.onBlur} />} />
                    </Field>
                    <Field id="plan-periodo" label="Cobrança">
                        <Controller
                            control={form.control}
                            name="periodo"
                            render={({ field }) => (
                                <OptionTabs id="plan-periodo" aria-label="Cobrança" value={field.value} onChange={field.onChange} options={PLAN_PERIODS.map((value) => ({ value, label: PLAN_PERIOD_LABELS[value] }))} />
                            )}
                        />
                    </Field>
                </div>
                <TextArea id="plan-publico" label="Para quem serve" rows={2} maxLength={PLAN_AUDIENCE_MAX} placeholder="Ex.: Para equipes que estão começando a vender pelo WhatsApp" error={errors.publico?.message} {...form.register("publico")} />
                <Controller
                    control={form.control}
                    name="beneficios"
                    render={({ field }) => (
                        <PlanBenefitsField value={field.value ?? []} onChange={field.onChange} errors={Array.isArray(errors.beneficios) ? errors.beneficios : undefined} error={Array.isArray(errors.beneficios) ? undefined : errors.beneficios?.message} />
                    )}
                />
                <div className={FORM_GRID}>
                    <Controller
                        control={form.control}
                        name="destaque"
                        render={({ field }) => <Switch id="plan-destaque" label={'Selo "Mais escolhido"'} helperText="Só um plano fica com o selo: marcar este tira dos outros." checked={field.value} onCheckedChange={field.onChange} />}
                    />
                    <Controller
                        control={form.control}
                        name="ativo"
                        render={({ field }) => <Switch id="plan-ativo" label="Ativo" helperText="Só os planos ativos aparecem na página inicial." checked={field.value} onCheckedChange={field.onChange} />}
                    />
                </div>
            </form>
        </Modal>
    )
}
