"use client"

import { Controller, type Control, type FieldErrors, type UseFormRegister } from "react-hook-form"
import { Input } from "@/components/ui/input"
import { Switch } from "@/components/ui/switch"
import { Checkbox } from "@/components/zaturno/checkbox"
import { Field } from "@/components/crm/field"
import { FORM_GRID } from "@/components/crm/form-grid"
import { OptionTabs } from "@/components/crm/option-tabs"
import { cn } from "@/lib/utils"
import { useWhatsAppNumberOptions } from "@/features/whatsapp/numbers/hooks/useWhatsAppNumberOptions"
import { COST_ALERT_LIMITS, COST_ALERT_LIMIT_LABELS, type CostAlertLimit } from "@/features/whatsapp/costs/alert-config"
import type { AlertSettingsInput } from "../../schemas"

const LIMIT_SHORT: Record<CostAlertLimit, string> = { menor: "Menor limite", plano: "Só o do plano", empresa: "Só o da empresa", numero: "Só o do número" }

interface WhatsAppCostAlertFieldsProps {
    control: Control<AlertSettingsInput>
    register: UseFormRegister<AlertSettingsInput>
    errors: FieldErrors<AlertSettingsInput>
    /** Campos editáveis (permissão e tipo ligado). */
    editable: boolean
}

/**
 * Configuração do alerta "Custo do WhatsApp perto do limite" (ZC-45): percentuais de aviso e crítico, qual limite vale,
 * o escopo (empresa e/ou números) e a faixa vermelha no topo. O ciclo é o mês do plano (fixo).
 */
export function WhatsAppCostAlertFields({ control, register, errors, editable }: WhatsAppCostAlertFieldsProps) {
    // ZC-47 (R2): instâncias de WhatsApp Web não têm custo nem limite de gasto — o escopo lista só os números da Meta.
    const numbers = useWhatsAppNumberOptions({ todos: true, canal: "meta" })
    const configErrors = errors.tipos?.custo_whatsapp?.config
    const lockedClass = cn(!editable && "cursor-not-allowed opacity-50")
    return (
        <div className="space-y-3 rounded-md border bg-muted/30 p-3" data-testid="whatsapp-cost-alert-fields">
            <div className={FORM_GRID}>
                <Field labelClassName="text-xs font-semibold" id="alerta-custo-aviso" label="Percentual de aviso (%)" error={configErrors?.percentualAviso?.message} className="w-full space-y-1.5">
                    <Input id="alerta-custo-aviso" type="number" inputMode="numeric" min={50} max={99} step={1} readOnly={!editable} aria-disabled={!editable} className={lockedClass} {...register("tipos.custo_whatsapp.config.percentualAviso", { valueAsNumber: true })} />
                </Field>
                <Field labelClassName="text-xs font-semibold" id="alerta-custo-critico" label="Percentual crítico (%)" error={configErrors?.percentualCritico?.message} className="w-full space-y-1.5">
                    <Input id="alerta-custo-critico" type="number" inputMode="numeric" min={51} max={100} step={1} readOnly={!editable} aria-disabled={!editable} className={lockedClass} {...register("tipos.custo_whatsapp.config.percentualCritico", { valueAsNumber: true })} />
                </Field>
            </div>
            <div className="space-y-1.5">
                <p className="text-xs font-semibold" id="alerta-custo-limite-label">
                    Limite considerado
                </p>
                <Controller
                    control={control}
                    name="tipos.custo_whatsapp.config.limite"
                    render={({ field }) => (
                        <OptionTabs<CostAlertLimit>
                            aria-labelledby="alerta-custo-limite-label"
                            options={COST_ALERT_LIMITS.map((value) => ({ value, label: LIMIT_SHORT[value], title: COST_ALERT_LIMIT_LABELS[value] }))}
                            value={field.value ?? "menor"}
                            onChange={field.onChange}
                            disabled={!editable}
                            className="w-full flex-wrap"
                        />
                    )}
                />
            </div>
            <div className="space-y-1.5">
                <p className="text-xs font-semibold">Escopo</p>
                <Controller
                    control={control}
                    name="tipos.custo_whatsapp.config.escopo"
                    render={({ field }) => {
                        const escopo = field.value ?? { empresa: true, numeros: "todos" as const }
                        const chosen = escopo.numeros === "todos" ? null : escopo.numeros
                        const toggleNumber = (id: string, checked: boolean) => {
                            const current = chosen ?? []
                            field.onChange({ ...escopo, numeros: checked ? [...current, id] : current.filter((item) => item !== id) })
                        }
                        return (
                            <div className="space-y-2">
                                <Checkbox id="alerta-custo-empresa" label="Total da empresa" checked={escopo.empresa} disabled={!editable} onCheckedChange={(checked) => field.onChange({ ...escopo, empresa: checked === true })} />
                                <OptionTabs<"todos" | "escolher">
                                    aria-label="Números no alerta"
                                    options={[
                                        { value: "todos", label: "Todos os números" },
                                        { value: "escolher", label: "Escolher números" },
                                    ]}
                                    value={chosen ? "escolher" : "todos"}
                                    onChange={(value) => field.onChange({ ...escopo, numeros: value === "todos" ? "todos" : [] })}
                                    disabled={!editable}
                                    className="w-full"
                                />
                                {chosen && (
                                    <ul className="space-y-1" aria-label="Números escolhidos">
                                        {(numbers.data ?? []).map((number) => (
                                            <li key={number.id}>
                                                <Checkbox id={`alerta-custo-numero-${number.id}`} label={number.titulo} checked={chosen.includes(number.id)} disabled={!editable} onCheckedChange={(checked) => toggleNumber(number.id, checked === true)} />
                                            </li>
                                        ))}
                                        {numbers.data?.length === 0 && <li className="text-xs text-muted-foreground">Nenhum número cadastrado.</li>}
                                    </ul>
                                )}
                            </div>
                        )
                    }}
                />
            </div>
            <Controller
                control={control}
                name="tipos.custo_whatsapp.config.faixaTopo"
                render={({ field }) => (
                    <label className="flex items-start gap-2 text-xs">
                        <Switch checked={field.value} disabled={!editable} onCheckedChange={field.onChange} aria-label="Mostrar a faixa vermelha no topo" />
                        <span>
                            <span className="block font-semibold">Mostrar a faixa vermelha no topo</span>
                            <span className="text-muted-foreground">A mesma faixa dos recursos do plano, que pode aparecer junto dela. Fechada, volta no dia seguinte ou quando o gasto sobe de faixa.</span>
                        </span>
                    </label>
                )}
            />
            <p className="text-xs text-muted-foreground">Ciclo: o mês do plano da empresa.</p>
        </div>
    )
}
