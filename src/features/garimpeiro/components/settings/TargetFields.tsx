"use client"

import { useEffect } from "react"
import { zodResolver } from "@hookform/resolvers/zod"
import { useForm, useWatch } from "react-hook-form"
import { Target, Undo2 } from "lucide-react"
import { Button } from "@/components/zaturno/button"
import { Card } from "@/components/zaturno/card"
import { Select } from "@/components/zaturno/select"
import { TextField } from "@/components/zaturno/text-field"
import { FORM_GRID } from "@/components/crm/form-grid"
import { DEFAULT_FUNNEL_BOARD, kanbanColumns } from "@/features/funnel/board"
import { useFunnelBoard } from "@/features/funnel/hooks/useFunnelBoard"
import { useCompanyMembers } from "@/features/companies/hooks/useCompanyDirectory"
import { guideTarget } from "@/features/guides/catalog/targets"
import { garimpeiroSettingsPatchSchema, type GarimpeiroSettingsPatch } from "../../schemas"
import { useSaveGarimpeiroSettings } from "../../hooks/useGarimpeiro"
import type { GarimpeiroSettingsDto } from "../../types"

const NONE = "nenhum"
type Values = Pick<GarimpeiroSettingsPatch, "pontuacaoMinima" | "colunaDestino" | "responsavelId">
const valuesOf = (data: GarimpeiroSettingsDto): Values => ({ pontuacaoMinima: data.pontuacaoMinima, colunaDestino: data.colunaDestino, responsavelId: data.responsavelId })

/**
 * Pontuação mínima, coluna do funil onde o lead garimpado entra (só colunas de andamento) e o responsável padrão
 * (sem responsável = o lead nasce sem dono, sem rodízio). Avisa quando a mínima passa do total possível.
 */
export function TargetFields({ data, canEdit }: { data: GarimpeiroSettingsDto; canEdit: boolean }) {
    const save = useSaveGarimpeiroSettings()
    const { board } = useFunnelBoard()
    const members = useCompanyMembers()
    const form = useForm<Values>({ resolver: zodResolver(garimpeiroSettingsPatchSchema.pick({ pontuacaoMinima: true, colunaDestino: true, responsavelId: true })), mode: "onChange", defaultValues: valuesOf(data) })
    useEffect(() => form.reset(valuesOf(data)), [data, form])
    const [minima, coluna, responsavel] = useWatch({ control: form.control, name: ["pontuacaoMinima", "colunaDestino", "responsavelId"] })
    const columns = kanbanColumns(board ?? DEFAULT_FUNNEL_BOARD).filter((column) => column.tipo === "andamento")
    const aboveTotal = typeof minima === "number" && data.ativos > 0 && minima > data.totalPossivel
    const dirty = form.formState.isDirty

    return (
        <Card icon={<Target />} title="Entrega" description="A partir de quantos pontos a empresa é entregue e onde ela entra no funil.">
            <div className="space-y-3">
                <div className={FORM_GRID}>
                    <div {...guideTarget("garimpeiro.minima")}>
                        <TextField
                            id="garimpeiro-minima"
                            label="Pontuação mínima"
                            type="number"
                            disabled={!canEdit}
                            error={form.formState.errors.pontuacaoMinima?.message ?? (aboveTotal ? `Passa do total possível (${data.totalPossivel}): nenhuma empresa seria entregue` : undefined)}
                            helperText={`Total possível hoje: ${data.totalPossivel} pontos.`}
                            {...form.register("pontuacaoMinima", { setValueAs: (value) => (value === "" || value === null ? null : Number(value)) })}
                        />
                    </div>
                    <div {...guideTarget("garimpeiro.coluna")}>
                        <Select
                            label="Coluna de destino no funil"
                            value={coluna ?? undefined}
                            placeholder="Escolha a coluna"
                            disabled={!canEdit}
                            options={columns.map((column) => ({ value: column.key, label: column.nome }))}
                            onValueChange={(value) => form.setValue("colunaDestino", value, { shouldDirty: true, shouldValidate: true })}
                            error={coluna && !columns.some((column) => column.key === coluna) ? "Esta coluna não existe mais ou deixou de ser de andamento" : undefined}
                        />
                    </div>
                    <Select
                        label="Responsável pelo lead"
                        value={responsavel ?? NONE}
                        disabled={!canEdit}
                        isLoading={members.isLoading}
                        className="sm:col-span-2"
                        options={[{ value: NONE, label: "Sem responsável" }, ...(members.data ?? []).map((member) => ({ value: member.id, label: member.nome }))]}
                        onValueChange={(value) => form.setValue("responsavelId", value === NONE ? null : value, { shouldDirty: true, shouldValidate: true })}
                        helperText={data.responsavelInvalido ? "O responsável escolhido não tem mais acesso: os próximos leads nascem sem responsável." : undefined}
                    />
                </div>
                {canEdit && (
                    <div className="flex justify-end gap-2">
                        <Button type="button" size="sm" disabled={!dirty || save.isPending} onClick={() => form.reset(valuesOf(data))}>
                            <Undo2 className="size-4" aria-hidden /> Desfazer
                        </Button>
                        <Button type="button" size="sm" appearance="primary" iconBefore="save" disabled={!dirty} isLoading={save.isPending} onClick={() => void form.handleSubmit((values) => save.mutate(values))()}>
                            Salvar
                        </Button>
                    </div>
                )}
            </div>
        </Card>
    )
}
