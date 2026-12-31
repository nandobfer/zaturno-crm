"use client"

import { Controller, type Control, type FieldErrors, type UseFormRegister } from "react-hook-form"
import { Input } from "@/components/ui/input"
import { Switch } from "@/components/ui/switch"
import { Field } from "@/components/crm/field"
import { InDevelopmentBadge } from "@/features/layout/components/ModulePlaceholder"
import { cn } from "@/lib/utils"
import { isActiveAlertType } from "../../constants"
import type { AlertSettingsInput } from "../../schemas"
import type { AlertTypeSettingDto } from "../../types"
import { WhatsAppCostAlertFields } from "./WhatsAppCostAlertFields"

interface AlertTypeSettingRowProps {
    item: AlertTypeSettingDto
    control: Control<AlertSettingsInput>
    register: UseFormRegister<AlertSettingsInput>
    errors: FieldErrors<AlertSettingsInput>
    ligado: boolean
    canEdit: boolean
}

/** Um tipo de alerta: liga/desliga com nome e descrição, e o prazo na unidade do tipo. */
export function AlertTypeSettingRow({ item, control, register, errors, ligado, canEdit }: AlertTypeSettingRowProps) {
    const active = isActiveAlertType(item.tipo) ? item.tipo : null
    const editable = canEdit && item.disponivel && active !== null
    const fieldId = `alerta-prazo-${item.tipo}`
    const prazoType = active && active !== "custo_whatsapp" ? active : null
    const error = prazoType ? errors.tipos?.[prazoType]?.prazo?.message : undefined

    return (
        <li className={cn("flex flex-col gap-3 py-3 sm:flex-row sm:items-start", !item.disponivel && "opacity-80")} data-testid={`alert-setting-${item.tipo}`}>
            <div className="flex min-w-0 flex-1 items-start gap-3">
                {active ? (
                    <Controller
                        control={control}
                        name={`tipos.${active}.ligado`}
                        render={({ field }) => (
                            <Switch
                                checked={item.disponivel ? field.value : false}
                                disabled={!editable}
                                aria-label={field.value ? `Desligar ${item.label}` : `Ligar ${item.label}`}
                                onCheckedChange={field.onChange}
                            />
                        )}
                    />
                ) : (
                    <Switch checked={false} disabled aria-label={`${item.label} (em desenvolvimento)`} />
                )}
                <div className="min-w-0 space-y-0.5">
                    <p className="flex flex-wrap items-center gap-2 text-sm font-medium">
                        {item.label}
                        {item.emDesenvolvimento && <InDevelopmentBadge />}
                    </p>
                    <p className="text-xs text-muted-foreground">{item.descricao}</p>
                    {item.aviso && <p className="text-xs text-amber-700 dark:text-amber-400">{item.aviso}</p>}
                    {active==='marketing_queda'&&<Field id="marketing-volume" label="Mínimo de marcos por semana" error={errors.tipos?.marketing_queda?.volume?.message}><Input id="marketing-volume" type="number" min={1} readOnly={!editable||!ligado} {...register('tipos.marketing_queda.volume',{valueAsNumber:true})}/></Field>}
                    {active === "custo_whatsapp" && (
                        <div className="pt-2">
                            <WhatsAppCostAlertFields control={control} register={register} errors={errors} editable={editable && ligado} />
                        </div>
                    )}
                </div>
            </div>
            <div className="w-full sm:w-48">
                {item.semPrazoProprio ? (
                    <p className="text-xs text-muted-foreground sm:pt-2">{item.semPrazoProprio}</p>
                ) : (
                    <Field labelClassName="text-xs font-semibold" id={fieldId} label={item.unidadeLabel ?? "Prazo"} error={error} className="w-full space-y-1.5">
                        {prazoType ? (
                            <Input
                                id={fieldId}
                                type="number"
                                inputMode="numeric"
                                step={1}
                                min={item.min ?? undefined}
                                max={item.max ?? undefined}
                                // `readOnly` (e não `disabled`): o react-hook-form devolve `undefined` para campo desabilitado.
                                readOnly={!editable || !ligado}
                                aria-disabled={!editable || !ligado}
                                className={cn((!editable || !ligado) && "cursor-not-allowed opacity-50")}
                                {...register(`tipos.${prazoType}.prazo`, { valueAsNumber: true })}
                            />
                        ) : (
                            <Input id={fieldId} type="number" value={item.prazo ?? ""} disabled readOnly />
                        )}
                    </Field>
                )}
            </div>
        </li>
    )
}
