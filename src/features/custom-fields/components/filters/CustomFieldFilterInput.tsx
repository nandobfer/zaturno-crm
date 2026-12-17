"use client"

import { useState } from "react"
import { ListChecks } from "lucide-react"
import { TextField } from "@/components/zaturno/text-field"
import { OptionTabs } from "@/components/crm/option-tabs"
import { PresetDateRangeFilter } from "@/components/crm/preset-date-range-filter"
import { CadastroMultiSelect } from "@/features/cadastros/components/CadastroMultiSelect"
import { filterKindFor, type CustomFieldFilter } from "../../filters"
import type { CustomFieldDto } from "../../types"

interface CustomFieldFilterInputProps {
    /** Só o que o controle usa: a lista de clientes passa o campo inteiro; o segmento da campanha, o resumo do campo. */
    def: Pick<CustomFieldDto, "chave" | "rotulo" | "tipo" | "opcoes">
    value: CustomFieldFilter | null
    /** `null` = sem filtro neste campo. */
    onChange: (filter: CustomFieldFilter | null) => void
    id?: string
}

/** Número digitado pt-BR ("1.250", "12,5") → número; vazio ou inválido → `null`. */
function toNumber(text: string): number | null {
    const trimmed = text.trim()
    if (!trimmed) return null
    const normalized = trimmed.includes(",") ? trimmed.replace(/\./g, "").replace(",", ".") : /^\d{1,3}(\.\d{3})+$/.test(trimmed) ? trimmed.replace(/\./g, "") : trimmed
    const value = Number(normalized)
    return Number.isFinite(value) ? value : null
}

/** Faixa numérica: grava ao sair do campo (ou Enter), para não consultar a cada tecla. */
function NumberRange({ def, value, onChange, id }: CustomFieldFilterInputProps) {
    const current = value?.tipo === "faixa" ? value : null
    const [min, setMin] = useState(current?.min != null ? String(current.min) : "")
    const [max, setMax] = useState(current?.max != null ? String(current.max) : "")
    const commit = () => {
        const range = { min: toNumber(min), max: toNumber(max) }
        onChange(range.min === null && range.max === null ? null : { chave: def.chave, tipo: "faixa", ...range })
    }
    const onKey = (event: React.KeyboardEvent) => event.key === "Enter" && commit()
    return (
        <div className="flex items-center gap-1.5">
            <TextField id={id} label={`${def.rotulo} mínimo`} isLabelHidden size="lg" className="min-w-0 flex-1" inputMode="decimal" value={min} onChange={(event) => setMin(event.target.value)} onBlur={commit} onKeyDown={onKey} placeholder="mín." />
            <span className="text-xs text-subtle">a</span>
            <TextField label={`${def.rotulo} máximo`} isLabelHidden size="lg" className="min-w-0 flex-1" inputMode="decimal" value={max} onChange={(event) => setMax(event.target.value)} onBlur={commit} onKeyDown={onKey} placeholder="máx." />
        </div>
    )
}

/** Controle de filtro de um campo personalizado, pelo tipo (lista de clientes). */
export function CustomFieldFilterInput(props: CustomFieldFilterInputProps) {
    const { def, value, onChange, id } = props
    switch (filterKindFor(def.tipo)) {
        case "opcoes":
            return (
                <CadastroMultiSelect
                    options={def.opcoes.map((option) => ({ value: option, label: option }))}
                    selected={value?.tipo === "opcoes" ? value.valores : []}
                    onSelect={(valores) => onChange(valores.length ? { chave: def.chave, tipo: "opcoes", valores } : null)}
                    placeholder="Todas"
                    icon={ListChecks}
                    searchable={def.opcoes.length > 8}
                    searchPlaceholder="Buscar opção..."
                />
            )
        case "sim_nao":
        case "preenchido": {
            const kind = filterKindFor(def.tipo) as "sim_nao" | "preenchido"
            const current = value?.tipo === kind ? (value.valor ? "sim" : "nao") : "todos"
            return (
                <OptionTabs
                    id={id}
                    aria-label={def.rotulo}
                    value={current}
                    onChange={(choice) => onChange(choice === "todos" ? null : { chave: def.chave, tipo: kind, valor: choice === "sim" })}
                    options={[
                        { value: "todos", label: "Todos" },
                        { value: "sim", label: kind === "sim_nao" ? "Sim" : "Preenchido" },
                        { value: "nao", label: kind === "sim_nao" ? "Não" : "Vazio" },
                    ]}
                />
            )
        }
        case "faixa":
            if (def.tipo === "data") {
                const range = value?.tipo === "faixa" ? value : null
                return (
                    <PresetDateRangeFilter
                        startDate={typeof range?.min === "string" ? range.min : ""}
                        endDate={typeof range?.max === "string" ? range.max : ""}
                        onChange={(next) => onChange(next.startDate || next.endDate ? { chave: def.chave, tipo: "faixa", min: next.startDate || null, max: next.endDate || null } : null)}
                        emptyLabel="Qualquer data"
                        presets={[]}
                    />
                )
            }
            return <NumberRange key={JSON.stringify(value)} {...props} />
    }
}
