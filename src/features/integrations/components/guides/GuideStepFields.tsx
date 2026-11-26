"use client"

import type { ReactNode } from "react"
import { Controller, useFormContext } from "react-hook-form"
import { Trash2 } from "lucide-react"
import { IconButton } from "@/components/zaturno/button"
import { Switch } from "@/components/zaturno/switch"
import { TextArea } from "@/components/zaturno/textarea"
import { TextField } from "@/components/zaturno/text-field"
import { GUIDE_LIMITS } from "@/features/guides/constants"
import type { GuideContentInput } from "@/features/guides/schemas"
import { GuideStepActions } from "./GuideStepActions"
import { GuideStepTargets } from "./GuideStepTargets"

interface GuideStepFieldsProps {
    index: number
    rota: string
    handle: ReactNode
    canRemove: boolean
    onRemove: () => void
}

/** Um passo do editor (ZC-24): título, texto (até duas linhas), "pular", destaques e botões. */
export function GuideStepFields({ index, rota, handle, canRemove, onRemove }: GuideStepFieldsProps) {
    const form = useFormContext<GuideContentInput>()
    const errors = form.formState.errors.passos?.[index]
    return (
        <fieldset className="flex min-w-0 flex-col gap-150 rounded-100 border border-default bg-surface p-200" aria-label={`Passo ${index + 1}`}>
            <div className="flex items-center gap-100">
                {handle}
                <legend className="flex-1 text-body font-semibold text-default">Passo {index + 1}</legend>
                <IconButton icon={Trash2} label={`Remover o passo ${index + 1}`} appearance="subtle" size="sm" disabled={!canRemove} onClick={onRemove} />
            </div>
            <TextField label="Título" maxLength={GUIDE_LIMITS.tituloPasso} isRequired {...form.register(`passos.${index}.titulo`)} error={errors?.titulo?.message} helperText="Use {{agente}} para o nome do agente assistente." />
            <TextArea label="Texto" maxLength={GUIDE_LIMITS.textoPasso} showCount rows={2} isRequired {...form.register(`passos.${index}.texto`)} error={errors?.texto?.message} helperText="Uma ou duas linhas, em primeira pessoa." />
            <GuideStepTargets index={index} rota={rota} />
            <Controller
                control={form.control}
                name={`passos.${index}.pularSemAlvo`}
                render={({ field }) => (
                    <Switch label="Pular quando o elemento não estiver na tela" helperText="Para elementos que dependem do perfil (ex.: abas do dashboard)." checked={Boolean(field.value)} onCheckedChange={field.onChange} />
                )}
            />
            <GuideStepActions index={index} />
        </fieldset>
    )
}
