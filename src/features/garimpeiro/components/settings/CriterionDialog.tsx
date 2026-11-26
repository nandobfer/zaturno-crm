"use client"

import { useEffect } from "react"
import { zodResolver } from "@hookform/resolvers/zod"
import { useForm } from "react-hook-form"
import { Button } from "@/components/zaturno/button"
import { Modal } from "@/components/zaturno/modal"
import { TextArea } from "@/components/zaturno/textarea"
import { TextField } from "@/components/zaturno/text-field"
import { FORM_GRID } from "@/components/crm/form-grid"
import { CRITERION_DESCRIPTION_MAX, CRITERION_NAME_MAX } from "../../constants"
import { criterionInputSchema, type CriterionFormValues, type CriterionInput } from "../../schemas"
import type { GarimpeiroCriterionDto } from "../../types"

const EMPTY: CriterionFormValues = { nome: "", descricao: "", peso: 10 }

/** Cadastro ou edição de um critério da empresa alvo ideal (nome, descrição e pontuação), com o schema da API. */
export function CriterionDialog({ open, criterion, pending, onClose, onSubmit }: { open: boolean; criterion: GarimpeiroCriterionDto | null; pending: boolean; onClose: () => void; onSubmit: (input: CriterionInput) => void }) {
    const form = useForm<CriterionFormValues, unknown, CriterionInput>({ resolver: zodResolver(criterionInputSchema), mode: "onChange", defaultValues: EMPTY })
    useEffect(() => {
        if (open) form.reset(criterion ? { nome: criterion.nome, descricao: criterion.descricao, peso: criterion.peso } : EMPTY)
    }, [open, criterion, form])
    const errors = form.formState.errors
    const submit = () => void form.handleSubmit(onSubmit)()

    return (
        <Modal
            open={open}
            onOpenChange={(next) => !next && onClose()}
            title={criterion ? "Editar critério" : "Novo critério"}
            icon={criterion ? "pencil" : "plus"}
            description="O que a empresa precisa ter para ser uma boa cliente e quantos pontos isso vale."
            footer={
                <>
                    <Button type="button" onClick={onClose}>
                        Cancelar
                    </Button>
                    <Button type="button" appearance="primary" isLoading={pending} onClick={submit}>
                        Salvar critério
                    </Button>
                </>
            }
        >
            <div className={FORM_GRID}>
                <TextField id="criterion-nome" label="Critério" maxLength={CRITERION_NAME_MAX} error={errors.nome?.message} className="sm:col-span-2" {...form.register("nome")} />
                <TextArea id="criterion-descricao" label="Descrição (opcional)" rows={3} maxLength={CRITERION_DESCRIPTION_MAX} error={errors.descricao?.message} className="sm:col-span-2" {...form.register("descricao")} />
                <TextField id="criterion-peso" label="Pontuação" type="number" error={errors.peso?.message} className="sm:col-span-2" {...form.register("peso", { valueAsNumber: true })} />
            </div>
        </Modal>
    )
}
