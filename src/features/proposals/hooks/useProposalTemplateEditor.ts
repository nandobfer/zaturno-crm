"use client"

import { useState } from "react"
import { useForm } from "react-hook-form"
import { zodResolver } from "@hookform/resolvers/zod"
import type { z } from "zod"
import { DEFAULT_PROPOSAL_TEXT } from "../constants"
import { proposalTemplateSchema, type ProposalTemplateInput } from "../schemas"
import type { ProposalTemplateDto, ProposalTemplateListDto } from "../types"
import { useDeleteProposalTemplate, useRemoveProposalTemplateImage, useSaveProposalTemplate } from "./useProposalTemplates"

type FormValues = z.input<typeof proposalTemplateSchema>

const valuesOf = (template: ProposalTemplateDto | null, defaultBranch: string | null, defaultCategory: string): FormValues =>
    template
        ? { nome: template.nome, categoryId: template.categoryId, filialId: template.filialId, texto: template.texto }
        : { nome: "", categoryId: defaultCategory, filialId: defaultBranch, texto: DEFAULT_PROPOSAL_TEXT }

/**
 * Editor de modelo de proposta (RN-023 a RN-027): categoria, filial, imagem e texto (validade e
 * pagamento são informados em cada proposta). Mesmo schema da API, imagem do topo enviada ao salvar e somente leitura quando o modelo está fora do poder de edição (RN-025). O pai remonta o
 * editor (`key`) a cada modelo escolhido.
 */
export function useProposalTemplateEditor(
    template: ProposalTemplateDto | null,
    list: ProposalTemplateListDto | undefined,
    onSaved: (saved: ProposalTemplateDto) => void,
    defaultCategory = "",
) {
    const editable = template ? template.editavel : Boolean(list?.filiaisEditaveis.length)
    const defaultBranch = list?.filiaisEditaveis[0]?.id ?? null
    const form = useForm<FormValues, unknown, ProposalTemplateInput>({ resolver: zodResolver(proposalTemplateSchema), defaultValues: valuesOf(template, defaultBranch, defaultCategory), mode: "onChange" })
    const [image, setImage] = useState<File | null>(null)
    const save = useSaveProposalTemplate()
    const remove = useDeleteProposalTemplate()
    const removeImage = useRemoveProposalTemplateImage()

    const submit = form.handleSubmit(async (input) => {
        const saved = await save.mutateAsync({ id: template?.id ?? null, input, image }).catch(() => null)
        if (!saved) return
        setImage(null)
        form.reset(valuesOf(saved, defaultBranch, defaultCategory))
        onSaved(saved)
    })

    return { form, editable, image, setImage, save, remove, removeImage, submit, dirty: form.formState.isDirty || Boolean(image) }
}
