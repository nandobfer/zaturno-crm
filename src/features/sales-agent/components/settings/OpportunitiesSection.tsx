"use client"

import { Controller } from "react-hook-form"
import { zodResolver } from "@hookform/resolvers/zod"
import { Info } from "lucide-react"
import { AnimatedNumber } from "@/components/motion/AnimatedNumber"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select"
import { Switch } from "@/components/ui/switch"
import { Textarea } from "@/components/ui/textarea"
import { FORM_GRID } from "@/components/crm/form-grid"
import { CONTROL_GROUP_MAX, EXTRA_OFFER_NOTICE, PLAY_DESCRIPTIONS, PLAY_LABELS, PLAYS, SEGMENT_DESCRIPTIONS, SEGMENT_LABELS, SEGMENTS, type Segment } from "../../constants"
import { opportunitiesSchema, type OpportunitiesSettings } from "../../schemas"
import type { AgentAttributeDto } from "../../types"
import { playAvailability } from "../../utils/rules"
import { SectionShell } from "./SectionShell"
import { Field, FieldMessage } from "@/components/crm/field"
import { useSectionForm } from "./useSectionForm"

const NONE = "__nenhum__"

interface OpportunitiesSectionProps {
    saved: OpportunitiesSettings
    attributes: AgentAttributeDto[]
    segments: Record<Segment, number>
    hasSuperiorFamily: boolean
    onDirtyChange: (dirty: boolean) => void
}

/** Aba Oportunidades: instrução por segmento, jogadas, atributos-chave, volume e grupo de controle. */
export function OpportunitiesSection({ saved, attributes, segments, hasSuperiorFamily, onDirtyChange }: OpportunitiesSectionProps) {
    const { form, dirty, submit, pending, undo } = useSectionForm<OpportunitiesSettings>("oportunidades", zodResolver(opportunitiesSchema) as never, saved, onDirtyChange)
    const errors = form.formState.errors
    const values = form.watch()
    const availability = playAvailability(values, hasSuperiorFamily)
    const usable = attributes.filter((attr) => !attr.interno)

    const attributeSelect = (name: "atributoChave" | "atributoComplementar", label: string) => (
        <div className="space-y-1.5">
            <Label>{label}</Label>
            <Controller
                control={form.control}
                name={name}
                render={({ field }) => (
                    <Select value={field.value ?? NONE} onValueChange={(value) => field.onChange(value === NONE ? null : value)}>
                        <SelectTrigger aria-label={label}>
                            <SelectValue />
                        </SelectTrigger>
                        <SelectContent>
                            <SelectItem value={NONE}>Nenhum</SelectItem>
                            {usable.map((attr) => (
                                <SelectItem key={attr.chave} value={attr.chave}>
                                    {attr.rotulo}
                                </SelectItem>
                            ))}
                        </SelectContent>
                    </Select>
                )}
            />
        </div>
    )

    return (
        <SectionShell title="Oportunidades" description="Como o agente usa o perfil de compra do cliente para abrir oportunidades." dirty={dirty} pending={pending} onUndo={undo} onSave={() => void submit()}>
            <div className="space-y-3">
                <p className="text-sm font-medium">Instrução por segmento</p>
                {SEGMENTS.map((segment) => (
                    <div key={segment} className="space-y-1.5 rounded-md border p-3">
                        <div className="flex items-center justify-between gap-2">
                            <Label htmlFor={`segment-${segment}`}>{SEGMENT_LABELS[segment]}</Label>
                            <span className="text-xs text-muted-foreground">
                                <AnimatedNumber value={segments[segment] ?? 0} /> clientes
                            </span>
                        </div>
                        <p className="text-xs text-muted-foreground">{SEGMENT_DESCRIPTIONS[segment]}</p>
                        <Textarea aria-invalid={Boolean(errors.instrucoes?.[segment]?.message)} id={`segment-${segment}`} rows={2} maxLength={300} {...form.register(`instrucoes.${segment}`)} />
                        <FieldMessage message={errors.instrucoes?.[segment]?.message} />
                    </div>
                ))}
            </div>

            <div className="space-y-2">
                <p className="text-sm font-medium">Jogadas</p>
                <p className="flex items-start gap-2 text-xs text-muted-foreground">
                    <Info className="mt-0.5 h-3.5 w-3.5 shrink-0" aria-hidden /> {EXTRA_OFFER_NOTICE}
                </p>
                {PLAYS.map((play) => {
                    const blocked = availability[play] && availability[play] !== "Jogada desligada" ? availability[play] : null
                    return (
                        <div key={play} className="flex items-start justify-between gap-3 rounded-md border p-3">
                            <label htmlFor={`play-${play}`} className="cursor-pointer">
                                <span className="block text-sm font-medium">{PLAY_LABELS[play]}</span>
                                <span className="block text-xs text-muted-foreground">{PLAY_DESCRIPTIONS[play]}</span>
                                {blocked && <span className="mt-1 block text-xs text-amber-700 dark:text-amber-300">{blocked}</span>}
                            </label>
                            <Controller control={form.control} name={`jogadas.${play}`} render={({ field }) => <Switch id={`play-${play}`} checked={field.value} onCheckedChange={field.onChange} disabled={Boolean(blocked)} />} />
                        </div>
                    )
                })}
            </div>

            <div className={FORM_GRID}>
                {attributeSelect("atributoChave", "Atributo-chave")}
                {attributeSelect("atributoComplementar", "Atributo complementar")}
                <Field id="agent-volume" label="Limite de volume (unidades)" error={errors.limiteVolume?.message}>
                    <Input id="agent-volume" type="number" {...form.register("limiteVolume", { valueAsNumber: true })} />
                </Field>
                <div className="space-y-1.5">
                    <Label htmlFor="agent-control">Grupo de controle (% dos atendimentos sem jogadas, até {CONTROL_GROUP_MAX}%)</Label>
                    <Input aria-invalid={Boolean(errors.grupoControle?.message)} id="agent-control" type="number" {...form.register("grupoControle", { valueAsNumber: true })} />
                    <FieldMessage message={errors.grupoControle?.message} />
                </div>
            </div>
        </SectionShell>
    )
}
