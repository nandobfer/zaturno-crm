"use client"

import { useEffect } from "react"
import { zodResolver } from "@hookform/resolvers/zod"
import { useForm, useWatch } from "react-hook-form"
import { Pencil, Plus } from "lucide-react"
import { Button } from "@/components/zaturno/button"
import { TextArea } from "@/components/zaturno/textarea"
import { TextField } from "@/components/zaturno/text-field"
import { FORM_GRID_COMPACT } from "@/components/crm/form-grid"
import { CRITERION_DESCRIPTION_MAX, CRITERION_NAME_MAX, CRITERION_WEIGHT_MAX } from "../../constants"
import { criterionInputSchema, type CriterionFormValues, type CriterionInput } from "../../schemas"
import type { GarimpeiroCriterionDto } from "../../types"
import { projectTotal } from "../../utils/criteria-projection"
import { InlineRowForm } from "./inline/InlineRowForm"

const EMPTY: CriterionFormValues = { nome: "", descricao: "", peso: 10 }
/** Sugestões rápidas de pontuação: só preenchem o campo, sem impor valor. */
export const WEIGHT_SUGGESTIONS = [5, 10, 20, 50] as const

interface CriterionInlineFormProps {
    criterion: GarimpeiroCriterionDto | null
    /** Número exibido à esquerda (posição na lista). */
    position: number
    total: number
    pending: boolean
    layoutId?: string
    onSubmit: (input: CriterionInput) => void
    onCancel: () => void
    /** Total possível projetado conforme o peso digitado (o cabeçalho do card mostra "120 → 130"). */
    onProjection: (projetado: number) => void
}

/** Critério criado ou editado no lugar da linha (ZC-52), com o schema da API. */
export function CriterionInlineForm({ criterion, position, total, pending, layoutId, onSubmit, onCancel, onProjection }: CriterionInlineFormProps) {
    const form = useForm<CriterionFormValues, unknown, CriterionInput>({
        resolver: zodResolver(criterionInputSchema),
        mode: "onChange",
        defaultValues: criterion ? { nome: criterion.nome, descricao: criterion.descricao, peso: criterion.peso } : EMPTY,
    })
    const peso = useWatch({ control: form.control, name: "peso" })
    const { projetado, percentual } = projectTotal({ total, original: criterion, peso: typeof peso === "number" ? peso : undefined })
    useEffect(() => onProjection(projetado), [projetado, onProjection])

    const { errors, isValid, isDirty } = form.formState
    const submit = () => void form.handleSubmit(onSubmit)()
    const pick = (value: number) => form.setValue("peso", value, { shouldValidate: true, shouldDirty: true })

    return (
        <InlineRowForm
            icon={criterion ? <Pencil /> : <Plus />}
            title={criterion ? "Editando critério" : "Novo critério"}
            hint="O que a empresa precisa ter para ser uma boa cliente e quantos pontos isso vale."
            leading={<span className="mt-2 w-6 text-right text-xs tabular-nums text-subtle">{position}.</span>}
            pending={pending}
            canSubmit={isValid && (criterion ? isDirty : true)}
            submitLabel={criterion ? "Salvar critério" : "Adicionar critério"}
            layoutId={layoutId}
            onSubmit={submit}
            onCancel={onCancel}
        >
            <div className={FORM_GRID_COMPACT}>
                <TextField id="criterion-nome" label="Critério" placeholder="Ex.: Atacadista de alimentos" maxLength={CRITERION_NAME_MAX} isRequired error={errors.nome?.message} {...form.register("nome")} />
                <div className="space-y-2">
                    <TextField
                        id="criterion-peso"
                        label="Pontuação"
                        type="number"
                        min={1}
                        max={CRITERION_WEIGHT_MAX}
                        step={1}
                        suffix="pts"
                        isRequired
                        inputClassName="tabular-nums"
                        error={errors.peso?.message}
                        helperText={percentual !== null ? <span data-testid="criterion-share">≈ {percentual}% do total</span> : undefined}
                        {...form.register("peso", { valueAsNumber: true })}
                    />
                    <div className="flex flex-wrap items-center gap-1" role="group" aria-label="Sugestões de pontuação">
                        {WEIGHT_SUGGESTIONS.map((value) => (
                            <Button key={value} type="button" size="sm" isSelected={peso === value} onClick={() => pick(value)}>
                                {value} pts
                            </Button>
                        ))}
                    </div>
                </div>
                <TextArea id="criterion-descricao" label="Descrição (opcional)" placeholder="Ajuda o agente a reconhecer o critério: sinais na web, exemplos." rows={2} maxLength={CRITERION_DESCRIPTION_MAX} showCount error={errors.descricao?.message} {...form.register("descricao")} />
            </div>
        </InlineRowForm>
    )
}
