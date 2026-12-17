"use client"

import { X } from "lucide-react"
import { CustomFieldFilterInput } from "@/features/custom-fields/components/filters/CustomFieldFilterInput"
import { SEGMENT_FIELDS_MAX, type SegmentInput } from "../../../schemas"
import type { SegmentClientFieldDto } from "../../../types"
import { CLIENT_FIELD_FALLBACK_LABEL, clientFieldValuesText, setClientField } from "../../../utils/client-field-filter"

type Filters = SegmentInput["filtros"]

interface ClientFieldFiltersProps {
    value: Filters
    onChange: (patch: Partial<Filters>) => void
    /** Campos de lista com "Filtro na lista" (`useSegmentClientFields`). */
    fields: SegmentClientFieldDto[]
    disabled?: boolean
}

/**
 * Grupo "Dados do cliente" (ZC-87): um seletor de opções por campo de lista do cliente (Categoria, Porte…).
 * Campos se somam (E); dentro de um campo vale qualquer opção (OU). Filtro gravado de campo que não aparece
 * mais (arquivado ou desmarcado) continua valendo e aparece abaixo para poder ser removido.
 */
export function ClientFieldFilters({ value, onChange, fields, disabled }: ClientFieldFiltersProps) {
    const selected = value.camposCliente ?? []
    // Mesmo teto do schema: no limite, os campos escolhidos seguem editáveis e os demais esperam um sair.
    const atLimit = selected.length >= SEGMENT_FIELDS_MAX
    const known = new Set(fields.map((field) => field.chave))
    const orphans = selected.filter((campo) => !known.has(campo.chave))
    const change = (chave: string, valores: string[]) => onChange({ camposCliente: setClientField(value.camposCliente, chave, valores) })

    return (
        <>
            {atLimit && !disabled && (
                <p role="status" className="text-xs text-muted-foreground">
                    {`Até ${SEGMENT_FIELDS_MAX} campos do cliente por público. Tire as opções de um campo para escolher outro.`}
                </p>
            )}
            {fields.map((field) => {
                const current = selected.find((campo) => campo.chave === field.chave)
                const labelId = `segment-client-field-${field.chave}`
                return (
                    <div key={field.chave} className="space-y-1.5">
                        <span className="text-sm font-medium leading-none" id={labelId}>
                            {field.rotulo}
                        </span>
                        <div role="group" aria-labelledby={labelId} className="w-full">
                            {disabled ? (
                                <p className="text-sm text-muted-foreground">{current ? clientFieldValuesText(current.valores) : "Todas"}</p>
                            ) : atLimit && !current ? (
                                <p className="text-sm text-muted-foreground">{`Todas — limite de ${SEGMENT_FIELDS_MAX} campos atingido`}</p>
                            ) : (
                                <CustomFieldFilterInput
                                    def={field}
                                    value={current ? { chave: field.chave, tipo: "opcoes", valores: current.valores } : null}
                                    onChange={(filter) => change(field.chave, filter?.tipo === "opcoes" ? filter.valores : [])}
                                />
                            )}
                        </div>
                    </div>
                )
            })}
            {orphans.map((campo) => (
                <div key={campo.chave} className="flex w-full items-center justify-between gap-2 rounded-md border border-dashed border-default px-3 py-2 text-sm">
                    <span className="min-w-0">
                        <span className="font-medium">{CLIENT_FIELD_FALLBACK_LABEL}</span>
                        <span className="text-muted-foreground">: {clientFieldValuesText(campo.valores)} · campo fora da lista de filtros</span>
                    </span>
                    {!disabled && (
                        <button type="button" onClick={() => change(campo.chave, [])} className="inline-flex shrink-0 items-center gap-1 font-medium text-foreground hover:underline">
                            <X className="h-3.5 w-3.5" aria-hidden /> Remover
                        </button>
                    )}
                </div>
            ))}
        </>
    )
}
