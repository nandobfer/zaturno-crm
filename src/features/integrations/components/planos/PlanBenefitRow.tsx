"use client"

import { IconButton } from "@/components/zaturno/button"
import { Checkbox } from "@/components/zaturno/checkbox"
import { Select } from "@/components/zaturno/select"
import { TextField } from "@/components/zaturno/text-field"
import { Field } from "@/components/crm/field"
import { MoneyInput } from "@/components/crm/money-input"
import { NumberInput } from "@/components/crm/number-input"
import { numberToTextBR } from "@/lib/number-mask"
import { PLAN_BENEFIT_MAX } from "@/features/plans/constants"
import { initialFeatureValue, PLAN_FEATURE_IDS, PLAN_FEATURES, type PlanFeatureId } from "@/features/plans/features"
import type { PlanBenefitInput } from "@/features/plans/schemas"

export interface BenefitErrors {
    rotulo?: { message?: string }
    feature?: { message?: string }
    valor?: { message?: string }
}

interface PlanBenefitRowProps {
    index: number
    value: PlanBenefitInput
    /** Features já usadas em outras linhas (não aparecem para escolha). */
    usedFeatures: ReadonlySet<PlanFeatureId>
    errors?: BenefitErrors
    canRemove: boolean
    onChange: (value: PlanBenefitInput) => void
    onRemove: () => void
}

const parseInteger = (text: string): number => Number(text.replace(/\./g, "").replace(",", ".")) || 0

/** Um benefício: rótulo exibido, a feature real (cada uma no máximo uma vez) e o valor (ou "Ilimitado"). */
export function PlanBenefitRow({ index, value, usedFeatures, errors, canRemove, onChange, onRemove }: PlanBenefitRowProps) {
    const def = PLAN_FEATURES[value.feature]
    const unlimited = value.valor === null
    const options = PLAN_FEATURE_IDS.map((id) => ({ value: id, label: PLAN_FEATURES[id].label, disabled: id !== value.feature && usedFeatures.has(id) }))
    const n = index + 1
    return (
        <div className="flex flex-col gap-100 rounded-100 border border-default p-150" data-testid="plan-benefit">
            <div className="flex items-start gap-100">
                <TextField
                    id={`plan-beneficio-${index}`}
                    label={`Rótulo do benefício ${n}`}
                    className="flex-1"
                    maxLength={PLAN_BENEFIT_MAX}
                    placeholder="Ex.: Até 1.500 clientes cadastrados"
                    value={value.rotulo}
                    error={errors?.rotulo?.message}
                    onChange={(event) => onChange({ ...value, rotulo: event.target.value })}
                />
                <IconButton type="button" icon="trash-2" appearance="subtle" label={`Remover o benefício ${n}`} disabled={!canRemove} onClick={onRemove} />
            </div>
            <div className="grid grid-cols-1 gap-100 sm:grid-cols-2">
                <Select
                    id={`plan-beneficio-${index}-feature`}
                    label={`Feature do benefício ${n}`}
                    options={options}
                    value={value.feature}
                    error={errors?.feature?.message}
                    onValueChange={(next) => {
                        const feature = next as PlanFeatureId
                        onChange({ ...value, feature, valor: initialFeatureValue(feature) })
                    }}
                />
                <Field id={`plan-beneficio-${index}-valor`} label={def.kind === "preco" ? "Preço por usuário/mês" : def.kind === "gasto" ? "Valor por mês (R$)" : def.kind === "disponibilidade" ? "Disponibilidade" : "Valor"} error={errors?.valor?.message}>
                    <div className="flex flex-col gap-075">
                        {def.kind === "disponibilidade" ? (
                            <Checkbox id={`plan-beneficio-${index}-valor`} label="Incluído neste plano" checked={value.valor === 1} onCheckedChange={(checked) => onChange({ ...value, valor: checked === true ? 1 : 0 })} />
                        ) : def.kind === "preco" ? (
                            <MoneyInput id={`plan-beneficio-${index}-valor`} value={value.valor ?? 0} onChange={(valor) => onChange({ ...value, valor })} />
                        ) : def.kind === "gasto" ? (
                            unlimited ? (
                                <NumberInput id={`plan-beneficio-${index}-valor`} decimais={0} disabled value="" placeholder="Ilimitado" onChange={() => undefined} />
                            ) : (
                                <MoneyInput id={`plan-beneficio-${index}-valor`} value={value.valor ?? 0} onChange={(valor) => onChange({ ...value, valor })} />
                            )
                        ) : (
                            <NumberInput
                                id={`plan-beneficio-${index}-valor`}
                                decimais={0}
                                disabled={unlimited}
                                value={unlimited ? "" : numberToTextBR(value.valor ?? 0)}
                                placeholder={unlimited ? "Ilimitado" : undefined}
                                onChange={(text) => onChange({ ...value, valor: parseInteger(text) })}
                            />
                        )}
                        {def.allowsUnlimited && (
                            <Checkbox
                                id={`plan-beneficio-${index}-ilimitado`}
                                label="Ilimitado"
                                checked={unlimited}
                                onCheckedChange={(checked) => onChange({ ...value, valor: checked === true ? null : def.min })}
                            />
                        )}
                    </div>
                </Field>
            </div>
            {def.kind !== "preco" && !unlimited && value.valor === 0 && <p className="text-body-small text-subtle">Com 0, o recurso fica indisponível neste plano.</p>}
        </div>
    )
}
