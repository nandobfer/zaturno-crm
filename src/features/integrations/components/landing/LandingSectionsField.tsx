"use client"

import { useWatch } from "react-hook-form"
import { Switch } from "@/components/zaturno/switch"
import { ToggleCard } from "@/components/crm/toggle-card"
import { SortableList } from "@/components/crm/sortable-list"
import { LANDING_LIMITS, LANDING_SECTION_LABELS } from "@/features/landing/constants"
import { LandingTextField } from "./LandingTextField"
import type { LandingFormApi } from "./landing-form"

/**
 * Ordem e visibilidade das seções do meio da página (topo e início sempre no alto, rodapé sempre no fim) e a rede de
 * partículas do início. Planos também some da página quando não há plano ativo.
 */
export function LandingSectionsField({ form, disabled }: { form: LandingFormApi; disabled?: boolean }) {
    const secoes = useWatch({ control: form.control, name: "conteudo.secoes" })
    const network = useWatch({ control: form.control, name: "conteudo.particulas.redeNoInicio" })
    const set = (next: typeof secoes) => form.setValue("conteudo.secoes", next, { shouldDirty: true, shouldValidate: true })

    return (
        <div className="flex flex-col gap-300">
            <div className="flex flex-col gap-100">
                <p className="text-body font-medium text-default">Seções</p>
                <p className="text-body-small text-subtle">O topo e o início ficam sempre no alto e o rodapé, no fim. Seção escondida some da página e do menu.</p>
                <SortableList
                    items={secoes}
                    getId={(section) => section.id}
                    label="Seções da página"
                    disabled={disabled}
                    handleLabel={(section) => `Arrastar a seção ${LANDING_SECTION_LABELS[section.id]}`}
                    handleTooltip="Arraste para mudar a ordem na página"
                    onReorder={(ids) => set(ids.map((id) => secoes.find((section) => section.id === id)!))}
                    renderItem={(section, drag) => (
                        <div className="flex items-center gap-150 rounded-100 border border-default bg-surface p-150" data-testid={`landing-section-${section.id}`}>
                            {drag.handle}
                            <span className="min-w-0 flex-1 text-body font-medium text-default">{LANDING_SECTION_LABELS[section.id]}</span>
                            <Switch
                                label={`Mostrar a seção ${LANDING_SECTION_LABELS[section.id]}`}
                                isLabelHidden
                                checked={section.visivel}
                                disabled={disabled}
                                onCheckedChange={(checked) => set(secoes.map((item) => (item.id === section.id ? { ...item, visivel: checked } : item)))}
                            />
                        </div>
                    )}
                />
            </div>
            <ToggleCard
                id="landing-rede-no-inicio"
                label="Rede de partículas no início"
                description="Linhas entre pontos que se ligam ao cursor, sobre o fundo de partículas da página."
                checked={network}
                disabled={disabled}
                onLabel="Ligada"
                offLabel="Desligada"
                onCheckedChange={(checked) => form.setValue("conteudo.particulas.redeNoInicio", checked, { shouldDirty: true })}
            />
            <LandingTextField
                form={form}
                name="conteudo.agentes.menu.rotulo"
                label="Nome do menu das páginas dos agentes"
                maxLength={LANDING_LIMITS.label}
                disabled={disabled}
                helperText="Aparece no topo e no rodapé de todas as páginas públicas. Os textos de cada página ficam nas abas dos agentes."
            />
        </div>
    )
}
