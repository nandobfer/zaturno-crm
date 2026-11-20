"use client"

import type { ReactNode } from "react"
import { DatePicker } from "@/components/crm/date-picker"
import { MoneyInput } from "@/components/crm/money-input"
import { MultiAutocomplete } from "@/components/crm/multi-autocomplete"
import { NumberInput } from "@/components/crm/number-input"
import { OptionTabs } from "@/components/crm/option-tabs"
import { Select } from "@/components/zaturno/select"
import { TextArea } from "@/components/zaturno/textarea"
import { formatNumberBR } from "@/lib/format"
import { numberToTextBR } from "@/lib/number-mask"
import { CUSTOM_FIELD_LIMITS } from "../../constants"
import { numberDecimals, toNumber } from "../../schemas"
import type { CustomFieldDto, CustomFieldValue } from "../../types"

const NONE = "__nenhuma__"

/**
 * Valor gravado → valor do formulário. Número e moeda viram texto pt-BR ("1.234,56"): o schema
 * converte de volta ao validar, então dá para digitar "1," sem o campo pular. Valor gravado fora
 * da regra (negativo, gigante) aparece como está, para o erro do campo pedir a correção.
 */
export function toFormValue(def: Pick<CustomFieldDto, "tipo">, value: CustomFieldValue | undefined): unknown {
    if (value === null || value === undefined) return def.tipo === "lista_multipla" ? [] : def.tipo === "sim_nao" ? null : ""
    if (def.tipo === "numero" && typeof value === "number") return numberToTextBR(value)
    if (def.tipo === "moeda" && typeof value === "number") return formatNumberBR(value)
    return value
}

/**
 * Valor do formulário (texto pt-BR "1.234,56" ou número) → número do `MoneyInput`; vazio fica `null`.
 * Usa a mesma conversão do schema: sinal e magnitude ficam como foram gravados.
 */
export function moneyValue(value: unknown): number | null {
    if (typeof value === "number") return value
    if (typeof value !== "string" || !value.trim()) return null
    const parsed = toNumber(value)
    return typeof parsed === "number" && Number.isFinite(parsed) ? parsed : null
}

/** Tipos com campo do DS, que trazem o próprio rótulo, dica e erro (sem o `Field` em volta). */
export const hasOwnLabel = (tipo: CustomFieldDto["tipo"]) => tipo === "texto" || tipo === "lista"

interface CustomFieldControlProps {
    def: CustomFieldDto
    id: string
    value: unknown
    onChange: (value: unknown) => void
    onBlur?: () => void
    invalid?: boolean
    /** Só nos tipos com `hasOwnLabel`: rótulo visível, erro e dica do campo do DS. Sem rótulo, o nome fica só para leitor de tela. */
    label?: string
    isRequired?: boolean
    error?: string
    hint?: ReactNode
}

/** Campo de formulário conforme o tipo do campo personalizado (largura total). */
export function CustomFieldControl({ def, id, value, onChange, onBlur, invalid, label, isRequired, error, hint }: CustomFieldControlProps) {
    const aria = { "aria-invalid": invalid || undefined }
    const own = { label: label ?? def.rotulo, isLabelHidden: label === undefined, isRequired, error, helperText: hint }
    switch (def.tipo) {
        case "texto":
            return <TextArea id={id} rows={1} value={String(value ?? "")} onChange={(event) => onChange(event.target.value)} onBlur={onBlur} maxLength={CUSTOM_FIELD_LIMITS.texto} {...own} {...aria} />
        case "numero":
            return <NumberInput id={id} decimais={numberDecimals(def) === "inteiro" ? 0 : 2} value={String(value ?? "")} onChange={onChange} onBlur={onBlur} placeholder="0" {...aria} />
        case "moeda":
            // Digitação bancária dos campos em R$; o formulário continua com o texto pt-BR que o schema converte.
            // Vazio ≠ 0: apagar tudo deixa o campo vazio (obrigatório vazio é cobrado pelo schema).
            return <MoneyInput allowEmpty id={id} value={moneyValue(value)} onChange={(next) => onChange(next === null ? "" : formatNumberBR(next))} onBlur={onBlur} {...aria} />
        case "data":
            return <DatePicker id={id} value={String(value ?? "")} onChange={(day) => onChange(day || null)} placeholder="Selecionar data" className="w-full" />
        case "sim_nao":
            return (
                <OptionTabs
                    id={id}
                    aria-label={def.rotulo}
                    value={value === true ? "sim" : value === false ? "nao" : "vazio"}
                    onChange={(choice) => onChange(choice === "sim" ? true : choice === "nao" ? false : null)}
                    options={[
                        { value: "vazio", label: "Não informado" },
                        { value: "sim", label: "Sim" },
                        { value: "nao", label: "Não" },
                    ]}
                />
            )
        case "lista":
            return (
                <Select
                    id={id}
                    {...own}
                    value={value ? String(value) : NONE}
                    onValueChange={(choice) => onChange(choice === NONE ? null : choice)}
                    options={[{ value: NONE, label: "Nenhuma" }, ...def.opcoes.map((option) => ({ value: option, label: option }))]}
                />
            )
        case "lista_multipla":
            return (
                <MultiAutocomplete
                    id={id}
                    aria-label={def.rotulo}
                    options={def.opcoes.map((option) => ({ value: option, label: option }))}
                    value={Array.isArray(value) ? (value as string[]) : []}
                    onChange={onChange}
                    placeholder="Escolher opções"
                    hideSelected
                />
            )
    }
}
