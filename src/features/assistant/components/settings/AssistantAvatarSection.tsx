"use client"

import { useState } from "react"
import { Controller, useWatch, type UseFormReturn } from "react-hook-form"
import { Download, RotateCcw, Upload } from "lucide-react"
import { toast } from "sonner"
import { Field } from "@/components/crm/field"
import { FORM_GRID } from "@/components/crm/form-grid"
import { OptionTabs } from "@/components/crm/option-tabs"
import { Button } from "@/components/zaturno/button"
import { Card } from "@/components/zaturno/card"
import { TextField } from "@/components/zaturno/text-field"
import type { AssistantFeatureSettings } from "@/features/ai/schemas"
import {
    ASSISTANT_AVATAR_BACKGROUNDS,
    ASSISTANT_AVATAR_BACKGROUND_LABELS,
    ASSISTANT_AVATAR_LIMITS,
    ASSISTANT_AVATAR_RING_LABELS,
    ASSISTANT_AVATAR_RINGS,
    DEFAULT_ASSISTANT_AVATAR,
    normalizeAssistantAvatar,
    type AssistantAvatarBackground,
    type AssistantAvatarRing,
    type AssistantAvatarSettings,
} from "../../avatar"
import { AssistantAvatar } from "../chat/AssistantAvatar"
import { AssistantAvatarJsonDialog } from "./AssistantAvatarJsonDialog"

const BACKGROUND_OPTIONS = ASSISTANT_AVATAR_BACKGROUNDS.map((value) => ({ value, label: ASSISTANT_AVATAR_BACKGROUND_LABELS[value] }))
const RING_OPTIONS = ASSISTANT_AVATAR_RINGS.map((value) => ({ value, label: ASSISTANT_AVATAR_RING_LABELS[value] }))

interface AssistantAvatarSectionProps {
    form: UseFormReturn<AssistantFeatureSettings>
    readOnly: boolean
}

/**
 * Identidade do avatar das respostas (ZC-32), em Integrações › IA › Agente Assistente › Geral: tamanho, marca,
 * espaçamentos, fundo/contorno e opacidade, com prévia ao vivo dos valores ainda não salvos, voltar ao padrão e
 * exportar/importar em JSON. Os padrões reproduzem as medidas do avatar anterior (28 px, `gap-2.5`, `mt-0.5`).
 */
export function AssistantAvatarSection({ form, readOnly }: AssistantAvatarSectionProps) {
    const watched = useWatch({ control: form.control, name: "avatar" })
    const avatar = normalizeAssistantAvatar(watched)
    const errors = (form.formState.errors.avatar ?? {}) as Partial<Record<keyof AssistantAvatarSettings, { message?: string }>>
    const errorOf = (key: keyof AssistantAvatarSettings) => errors[key]?.message
    const [dialog, setDialog] = useState<{ mode: "import" | "export"; json: string } | null>(null)

    const toDefault = () => form.setValue("avatar", DEFAULT_ASSISTANT_AVATAR, { shouldDirty: true, shouldValidate: true })
    const openExport = () => setDialog({ mode: "export", json: JSON.stringify(normalizeAssistantAvatar(form.getValues("avatar")), null, 2) })
    const openImport = () => setDialog({ mode: "import", json: "" })
    const importAvatar = (nextAvatar: AssistantAvatarSettings) => {
        form.setValue("avatar", nextAvatar, { shouldDirty: true, shouldValidate: true })
        toast.success("Configuração importada. Salve para aplicar.")
    }

    const { size, markWidth, gap, offsetY, opacity } = ASSISTANT_AVATAR_LIMITS

    return (
        <Card title="Avatar das respostas" description="Círculo com a marca do Zaturno ao lado de cada resposta do assistente. A prévia usa os valores ainda não salvos.">
            <div className="space-y-4">
                <div className={FORM_GRID}>
                    <TextField
                        id="assistant-avatar-size"
                        label="Tamanho do avatar (px)"
                        type="number"
                        min={size.min}
                        max={size.max}
                        step={1}
                        error={errorOf("size")}
                        helperText={`Diâmetro do círculo, de ${size.min} a ${size.max} px. A marca é ajustada para caber dentro dele.`}
                        disabled={readOnly}
                        {...form.register("avatar.size", { valueAsNumber: true })}
                    />
                    <TextField
                        id="assistant-avatar-mark-width"
                        label="Tamanho da marca (% do avatar)"
                        type="number"
                        min={markWidth.min}
                        max={markWidth.max}
                        step={1}
                        error={errorOf("markWidth")}
                        helperText={`Largura da marca, de ${markWidth.min}% a ${markWidth.max}% do avatar.`}
                        disabled={readOnly}
                        {...form.register("avatar.markWidth", { valueAsNumber: true })}
                    />
                    <TextField
                        id="assistant-avatar-gap"
                        label="Distância até a mensagem (px)"
                        type="number"
                        min={gap.min}
                        max={gap.max}
                        step={1}
                        error={errorOf("gap")}
                        helperText={`Espaço entre o avatar e o balão, de ${gap.min} a ${gap.max} px.`}
                        disabled={readOnly}
                        {...form.register("avatar.gap", { valueAsNumber: true })}
                    />
                    <TextField
                        id="assistant-avatar-offset"
                        label="Deslocamento vertical (px)"
                        type="number"
                        min={offsetY.min}
                        max={offsetY.max}
                        step={1}
                        error={errorOf("offsetY")}
                        helperText={`Ajuste fino em relação ao topo da mensagem, de ${offsetY.min} a ${offsetY.max} px.`}
                        disabled={readOnly}
                        {...form.register("avatar.offsetY", { valueAsNumber: true })}
                    />
                    <TextField
                        id="assistant-avatar-opacity"
                        label="Opacidade do avatar (%)"
                        type="number"
                        min={opacity.min}
                        max={opacity.max}
                        step={1}
                        error={errorOf("opacity")}
                        helperText={`De ${opacity.min}% a ${opacity.max}%.`}
                        className="sm:col-span-2"
                        disabled={readOnly}
                        {...form.register("avatar.opacity", { valueAsNumber: true })}
                    />
                </div>

                <Field id="assistant-avatar-background" label="Fundo do círculo" error={errorOf("background")}>
                    <Controller
                        control={form.control}
                        name="avatar.background"
                        render={({ field }) => (
                            <OptionTabs<AssistantAvatarBackground>
                                id="assistant-avatar-background"
                                aria-label="Fundo do círculo"
                                options={BACKGROUND_OPTIONS}
                                value={field.value}
                                onChange={field.onChange}
                                disabled={readOnly}
                                className="w-full"
                            />
                        )}
                    />
                </Field>

                <Field id="assistant-avatar-ring" label="Contorno do círculo" error={errorOf("ring")}>
                    <Controller
                        control={form.control}
                        name="avatar.ring"
                        render={({ field }) => (
                            <OptionTabs<AssistantAvatarRing> id="assistant-avatar-ring" aria-label="Contorno do círculo" options={RING_OPTIONS} value={field.value} onChange={field.onChange} disabled={readOnly} className="w-full" />
                        )}
                    />
                </Field>

                <div>
                    <p className="text-body-small font-medium text-subtle">Prévia</p>
                    <div className="mt-2 flex items-start rounded-lg border border-default bg-background p-4" style={{ gap: avatar.gap }} data-testid="assistant-avatar-preview">
                        <AssistantAvatar avatar={avatar} />
                        <p className="min-w-0 flex-1">
                            <span className="inline-block rounded-2xl rounded-bl-sm border border-primary/30 bg-primary/15 px-3.5 py-2 text-body">Exemplo de resposta do assistente.</span>
                        </p>
                    </div>
                </div>

                {!readOnly && (
                    <div className="flex flex-wrap gap-2">
                        <Button type="button" size="sm" iconBefore={RotateCcw} onClick={toDefault}>
                            Voltar ao padrão
                        </Button>
                        <Button type="button" size="sm" iconBefore={Download} onClick={openExport}>
                            Exportar JSON
                        </Button>
                        <Button type="button" size="sm" iconBefore={Upload} onClick={openImport}>
                            Importar JSON
                        </Button>
                    </div>
                )}
            </div>
            {dialog && <AssistantAvatarJsonDialog mode={dialog.mode} json={dialog.json} onClose={() => setDialog(null)} onImport={importAvatar} />}
        </Card>
    )
}
