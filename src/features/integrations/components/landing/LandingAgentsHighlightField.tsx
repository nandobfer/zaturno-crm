"use client"

import { useWatch, type FieldPath } from "react-hook-form"
import { TextField } from "@/components/zaturno/text-field"
import { OptionTabs } from "@/components/crm/option-tabs"
import { ToggleCard } from "@/components/crm/toggle-card"
import { FORM_GRID } from "@/components/crm/form-grid"
import {
    AGENTS_HIGHLIGHT_AFTER_OPEN,
    AGENTS_HIGHLIGHT_COLORS,
    AGENTS_HIGHLIGHT_EFFECT_HINTS,
    AGENTS_HIGHLIGHT_EFFECTS,
    AGENTS_HIGHLIGHT_INTENSITIES,
    AGENTS_HIGHLIGHT_LABELS,
    AGENTS_HIGHLIGHT_LIMITS,
    AGENTS_HIGHLIGHT_REPEATS,
    AGENTS_HIGHLIGHT_RHYTHMS,
} from "@/features/landing/agents-highlight-schema"
import { LandingAgentsHighlightPreview } from "./LandingAgentsHighlightPreview"
import type { LandingForm, LandingFormApi } from "./landing-form"

type Choice = "efeito" | "intensidade" | "cor" | "ritmo" | "repeticao" | "aposAbrir"

const CHOICES: Record<Choice, readonly string[]> = {
    efeito: AGENTS_HIGHLIGHT_EFFECTS,
    intensidade: AGENTS_HIGHLIGHT_INTENSITIES,
    cor: AGENTS_HIGHLIGHT_COLORS,
    ritmo: AGENTS_HIGHLIGHT_RHYTHMS,
    repeticao: AGENTS_HIGHLIGHT_REPEATS,
    aposAbrir: AGENTS_HIGHLIGHT_AFTER_OPEN,
}

const path = (field: string) => `conteudo.destaqueAgentes.${field}` as FieldPath<LandingForm>

/**
 * Aba "Destaque do topo" (ZC-61): o destaque animado do botão "Agentes" das páginas públicas, com a prévia ao vivo do
 * rascunho. Desligado, os campos continuam à vista, desabilitados.
 */
export function LandingAgentsHighlightField({ form, disabled }: { form: LandingFormApi; disabled?: boolean }) {
    const config = useWatch({ control: form.control, name: "conteudo.destaqueAgentes" })
    const off = disabled || !config.ativo
    const set = (field: string, value: unknown) => form.setValue(path(field), value as never, { shouldDirty: true, shouldValidate: true })

    const choice = (field: Choice, label: string, helper?: string) => (
        <div className="flex min-w-0 flex-col gap-075">
            <p id={`landing-destaque-${field}`} className="text-body-small font-medium text-default">
                {label}
            </p>
            <OptionTabs
                aria-labelledby={`landing-destaque-${field}`}
                options={CHOICES[field].map((value) => ({ value, label: (AGENTS_HIGHLIGHT_LABELS[field] as Record<string, string>)[value] }))}
                value={config[field]}
                onChange={(value) => set(field, value)}
                disabled={off}
            />
            {helper && <p className="text-body-small text-subtle">{helper}</p>}
        </div>
    )
    const number = (field: "atrasoSegundos" | "pulsos", label: string, { min, max }: { min: number; max: number }) => (
        <TextField
            id={`landing-destaque-${field}`}
            type="number"
            inputMode="numeric"
            min={min}
            max={max}
            step={1}
            label={label}
            disabled={off}
            error={form.getFieldState(path(field), form.formState).error?.message}
            {...form.register(path(field), { valueAsNumber: true })}
        />
    )

    return (
        <div className="flex flex-col gap-300">
            <ToggleCard
                id="landing-destaque-ativo"
                label="Destacar o botão Agentes"
                description="Um realce animado no botão Agentes do topo de todas as páginas públicas. Não escurece a tela nem atrapalha o clique."
                checked={config.ativo}
                disabled={disabled}
                onLabel="Ligado"
                offLabel="Desligado"
                onCheckedChange={(checked) => set("ativo", checked)}
            />
            <LandingAgentsHighlightPreview config={config} />
            {choice("efeito", "Efeito", AGENTS_HIGHLIGHT_EFFECT_HINTS[config.efeito])}
            <div className={FORM_GRID}>
                {choice("intensidade", "Intensidade")}
                {choice("ritmo", "Velocidade")}
            </div>
            {choice("cor", "Cor", "Cores do tema da página, para o destaque combinar com o resto.")}
            <div className={FORM_GRID}>
                {number("atrasoSegundos", "Começa depois de (segundos)", AGENTS_HIGHLIGHT_LIMITS.delay)}
                {choice("repeticao", "Quantas vezes")}
                {config.repeticao === "chamada" && number("pulsos", "Número de vezes", AGENTS_HIGHLIGHT_LIMITS.pulses)}
            </div>
            {choice("aposAbrir", "Depois que o visitante abrir o menu", "Guardado só no navegador de quem visita. Com movimento reduzido no aparelho, o realce fica parado.")}
            <ToggleCard
                id="landing-destaque-celular"
                label="Também no celular"
                description="Um ponto pulsante no botão do menu e um ponto parado no título Agentes do menu aberto."
                checked={config.celular}
                disabled={off}
                onLabel="Ligado"
                offLabel="Desligado"
                onCheckedChange={(checked) => set("celular", checked)}
            />
        </div>
    )
}
