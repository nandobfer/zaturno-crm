"use client"

import { useWatch, type UseFormReturn } from "react-hook-form"
import { RangeSlider } from "@/components/crm/range-slider"
import { DEFAULT_GARIMPEIRO_JEV_BAND, type GarimpeiroFeatureSettings, type GarimpeiroJevBand } from "../../schemas"

const MARKS = [
    { value: 1, label: "1%" },
    { value: 50, label: "50%" },
    { value: 99, label: "99%" },
] as const

type BandKey = keyof GarimpeiroFeatureSettings["jevLimiares"]

const BANDS: Array<{ key: BandKey; titulo: string; uso: string }> = [
    { key: "criterios", titulo: "Critérios da empresa alvo", uso: "o critério" },
    { key: "motivos", titulo: "Motivos de desqualificação", uso: "o motivo" },
]

/**
 * Limiares do JEV do Agente Garimpeiro (ZC-66), um slider de dois pontos por uso: vermelho ("não") à esquerda do
 * primeiro ponto, amarelo no meio (incerto: vale o modelo de texto) e verde ("sim") à direita do segundo.
 */
export function GarimpeiroJevThresholds({ form, readOnly }: { form: UseFormReturn<GarimpeiroFeatureSettings>; readOnly: boolean }) {
    const limiares = useWatch({ control: form.control, name: "jevLimiares" })
    const set = (key: BandKey, value: GarimpeiroJevBand) => form.setValue(`jevLimiares.${key}`, value, { shouldDirty: true, shouldValidate: true })

    return (
        <div className="space-y-4">
            {BANDS.map(({ key, titulo, uso }) => {
                const band = limiares?.[key] ?? DEFAULT_GARIMPEIRO_JEV_BAND
                return (
                    <section key={key} className="flex flex-col gap-150" aria-labelledby={`garimpeiro-jev-band-${key}`} data-testid={`garimpeiro-jev-band-${key}`}>
                        <div className="flex flex-col gap-025">
                            <h3 id={`garimpeiro-jev-band-${key}`} className="text-body font-semibold text-default">
                                {titulo}
                            </h3>
                            <p className="text-body-small text-subtle">
                                &quot;Não&quot; até {band.nao}%, &quot;sim&quot; a partir de {band.sim}%. No meio, o JEV está em dúvida e vale o modelo de texto para {uso}.
                            </p>
                        </div>
                        <RangeSlider
                            value={[band.nao, band.sim]}
                            onChange={([nao, sim]) => set(key, { nao, sim })}
                            min={1}
                            max={99}
                            minGap={1}
                            collision="push"
                            thumbs={[
                                { "aria-label": `${titulo}: "não" até (%)`, className: "border-(--sp-background-danger-bold) ring-(--sp-background-danger-bold)/30" },
                                { "aria-label": `${titulo}: "sim" a partir de (%)`, className: "border-(--sp-background-success-bold) ring-(--sp-background-success-bold)/30" },
                            ]}
                            segments={["bg-danger-bold/80", "bg-warning-bold", "bg-success-bold"]}
                            formatValue={(n) => `${n}%`}
                            marks={MARKS}
                            disabled={readOnly}
                        />
                    </section>
                )
            })}
        </div>
    )
}
