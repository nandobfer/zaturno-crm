"use client"

import { Controller } from "react-hook-form"
import { zodResolver } from "@hookform/resolvers/zod"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import { OptionTabs } from "@/components/crm/option-tabs"
import { Switch } from "@/components/ui/switch"
import { Textarea } from "@/components/ui/textarea"
import { FORM_GRID } from "@/components/crm/form-grid"
import { AGENT_TONE_LABELS, AGENT_TONES, type AgentTone } from "../../constants"
import { generalDraftSchema, type GeneralSettings } from "../../schemas"
import { introduction } from "../../utils/rules"
import { SectionShell, SwitchRow } from "./SectionShell"
import { Field } from "@/components/crm/field"
import { useSectionForm } from "./useSectionForm"

/** Aba Geral: identidade, tom e estilo do agente, com a prévia da apresentação. */
export function GeneralSection({ saved, companyName, onDirtyChange }: { saved: GeneralSettings; companyName: string; onDirtyChange: (dirty: boolean) => void }) {
    const { form, dirty, submit, pending, undo } = useSectionForm<GeneralSettings>("geral", zodResolver(generalDraftSchema) as never, saved, onDirtyChange)
    const errors = form.formState.errors
    const values = form.watch()
    return (
        <SectionShell title="Geral" description="Como o agente se apresenta e fala com o cliente." dirty={dirty} pending={pending} onUndo={undo} onSave={() => void submit()}>
            <div className={FORM_GRID}>
                <Field id="agent-name" label="Nome do agente" error={errors.nome?.message} className="space-y-1.5 sm:col-span-2">
                    <Input id="agent-name" maxLength={40} placeholder="Ex.: Ana" {...form.register("nome")} />
                </Field>
                <div className="space-y-1.5 sm:col-span-2">
                    <Label htmlFor="agent-tone">Tom</Label>
                    <Controller
                        control={form.control}
                        name="tom"
                        render={({ field }) => <OptionTabs<AgentTone> id="agent-tone" aria-label="Tom" value={field.value} onChange={field.onChange} options={AGENT_TONES.map((tone) => ({ value: tone, label: AGENT_TONE_LABELS[tone] }))} />}
                    />
                </div>
                <Field id="agent-greeting" label="Saudação" error={errors.saudacao?.message} className="space-y-1.5 sm:col-span-2">
                    <Input id="agent-greeting" maxLength={300} placeholder="Como posso te ajudar?" {...form.register("saudacao")} />
                </Field>
                <Field id="agent-style" label="Instruções de estilo" error={errors.instrucoesEstilo?.message} className="space-y-1.5 sm:col-span-2">
                    <Textarea id="agent-style" rows={4} maxLength={1000} placeholder="Ex.: frases curtas; trate o cliente por você." {...form.register("instrucoesEstilo")} />
                </Field>
            </div>
            <SwitchRow
                id="agent-assistant"
                label="Apresentar-se como assistente virtual"
                description="Mesmo desligado, se perguntarem, o agente diz que é um assistente virtual e oferece passar para uma pessoa."
                control={<Controller control={form.control} name="apresentarComoAssistente" render={({ field }) => <Switch id="agent-assistant" checked={field.value} onCheckedChange={field.onChange} />} />}
            />
            <SwitchRow id="agent-emojis" label="Usar emojis" description="Com moderação, quando combinar com o tom." control={<Controller control={form.control} name="emojis" render={({ field }) => <Switch id="agent-emojis" checked={field.value} onCheckedChange={field.onChange} />} />} />
            <SwitchRow
                id="agent-mirror"
                label="Espelhar a formalidade do cliente"
                description="Mais curto e direto com quem escreve informal (sem gírias); mais completo com quem escreve formal."
                control={<Controller control={form.control} name="espelharFormalidade" render={({ field }) => <Switch id="agent-mirror" checked={field.value} onCheckedChange={field.onChange} />} />}
            />
            <div className="rounded-lg border bg-muted/40 p-3 text-sm">
                <p className="mb-1 text-xs font-medium text-muted-foreground">Prévia da apresentação</p>
                <p>{introduction({ nome: values.nome || "{nome}", apresentarComoAssistente: values.apresentarComoAssistente, saudacao: values.saudacao ?? "" }, "João", companyName)}</p>
            </div>
        </SectionShell>
    )
}
