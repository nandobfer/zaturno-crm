"use client"

import { useForm, useWatch } from "react-hook-form"
import { zodResolver } from "@hookform/resolvers/zod"
import { Button } from "@/components/zaturno/button"
import { Switch } from "@/components/zaturno/switch"
import { TextArea } from "@/components/zaturno/textarea"
import { TextField } from "@/components/zaturno/text-field"
import { assistantSkillInputSchema, type AssistantSkillDto, type AssistantSkillInput } from "../../skills"

interface AssistantSkillFormProps {
    initial: AssistantSkillDto | null
    pending: boolean
    onSubmit: (input: AssistantSkillInput) => void
    onCancel: () => void
}

/** Skill criada à mão (mesmo schema da API). O nome não muda depois de criada; arquivos de apoio só pela instalação. */
export function AssistantSkillForm({ initial, pending, onSubmit, onCancel }: AssistantSkillFormProps) {
    const form = useForm<AssistantSkillInput>({
        resolver: zodResolver(assistantSkillInputSchema),
        mode: "onChange",
        defaultValues: initial ? { name: initial.name, description: initial.description, body: initial.body, enabled: initial.enabled, files: [] } : { name: "", description: "", body: "", enabled: false, files: [] },
    })
    const enabled = useWatch({ control: form.control, name: "enabled" })
    const errors = form.formState.errors
    return (
        <div className="space-y-4" role="group" aria-label="Skill">
            <TextField id="skill-name" label="Nome" disabled={Boolean(initial)} error={errors.name?.message} helperText="Letras minúsculas, números e hífen." {...form.register("name")} />
            <TextArea id="skill-description" label="Quando usar (descrição)" rows={3} error={errors.description?.message} {...form.register("description")} />
            <TextArea id="skill-body" label="Instruções" rows={12} error={errors.body?.message} {...form.register("body")} />
            <Switch label="Skill ligada" checked={enabled} onCheckedChange={(value) => form.setValue("enabled", value, { shouldDirty: true })} />
            <div className="flex justify-end gap-2">
                <Button type="button" appearance="subtle" onClick={onCancel}>
                    Cancelar
                </Button>
                <Button type="button" appearance="primary" isLoading={pending} onClick={() => void form.handleSubmit((values) => onSubmit({ ...values, files: [] }))()}>
                    Salvar skill
                </Button>
            </div>
        </div>
    )
}
