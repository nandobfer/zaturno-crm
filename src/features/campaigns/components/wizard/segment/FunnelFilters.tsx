"use client"

import { useMemo } from "react"
import { format } from "date-fns"
import { ptBR } from "date-fns/locale"
import { Label } from "@/components/zaturno/field"
import { MultiAutocomplete, type AutocompleteOption } from "@/components/crm/multi-autocomplete"
import { INTEREST_LABELS, InterestFlames } from "@/components/crm/interest-flames"
import { DEFAULT_FUNNEL_BOARD, OPT_OUT_STAGE, orderedColumns } from "@/features/funnel/board"
import { useFunnelBoard } from "@/features/funnel/hooks/useFunnelBoard"
import { CAMPAIGN_STATUS_LABEL } from "../../../constants"
import type { SegmentInput } from "../../../schemas"
import type { CampaignListItemDto } from "../../../types"
import { ToggleChip, toggleIn } from "../ToggleChip"

type Filters = SegmentInput["filtros"]

interface FunnelFiltersProps {
    value: Filters
    onChange: (patch: Partial<Filters>) => void
    previousCampaigns: CampaignListItemDto[]
    disabled?: boolean
}

/** Grupo "Funil e interesse": etapa do funil (colunas do quadro da empresa, sem Opt-out), interesse mínimo e campanha anterior. */
export function FunnelFilters({ value, onChange, previousCampaigns, disabled }: FunnelFiltersProps) {
    const { board } = useFunnelBoard()
    const stages = orderedColumns(board ?? DEFAULT_FUNNEL_BOARD).filter((column) => column.key !== OPT_OUT_STAGE)
    const campaignOptions = useMemo<AutocompleteOption[]>(
        () =>
            previousCampaigns.map((campaign) => ({
                value: campaign.id,
                label: `${campaign.codigo} · ${campaign.nome}`,
                description: `${CAMPAIGN_STATUS_LABEL[campaign.status]} · ${format(new Date(campaign.criadaEm), "dd/MM/yyyy", { locale: ptBR })}`,
            })),
        [previousCampaigns],
    )
    const interest = value.interesseMin ?? 0
    return (
        <>
            <div className="space-y-1.5">
                <span className="text-sm font-medium leading-none" id="segment-stages">
                    Etapa do funil
                </span>
                <div className="flex flex-wrap gap-2" role="group" aria-labelledby="segment-stages">
                    {stages.map((stage) => (
                        <ToggleChip key={stage.key} active={(value.etapas ?? []).includes(stage.key)} disabled={disabled} onToggle={() => onChange({ etapas: toggleIn(value.etapas, stage.key) })}>
                            {stage.nome}
                        </ToggleChip>
                    ))}
                </div>
            </div>
            <div className="space-y-1.5">
                <Label id="segment-interest">Interesse mínimo</Label>
                <div className="flex flex-wrap items-center gap-3">
                    <InterestFlames size="md" value={interest} onChange={(next) => onChange({ interesseMin: next > 0 ? next : null })} disabled={disabled} aria-labelledby="segment-interest" />
                    <span className="text-sm text-muted-foreground" aria-live="polite">
                        {interest > 0 ? `A partir de ${interest} — ${INTEREST_LABELS[interest]}` : "Qualquer interesse"}
                    </span>
                </div>
            </div>
            <div className="space-y-1.5">
                <Label htmlFor="segment-previous">Participou da campanha</Label>
                <MultiAutocomplete
                    id="segment-previous"
                    options={campaignOptions}
                    value={value.campanhasAnteriores ?? []}
                    onChange={(campanhasAnteriores) => onChange({ campanhasAnteriores })}
                    placeholder={campaignOptions.length ? "Buscar por código ou nome…" : "Nenhuma campanha anterior"}
                    emptyText="Nenhuma campanha encontrada"
                    chipLabel={(option) => option.label.split(" · ")[0]}
                    disabled={disabled || campaignOptions.length === 0}
                />
            </div>
        </>
    )
}
