import { normalizeText } from "@/lib/constants/ufs"
import type { SourceEntry, SourceOptions, SourcePick } from "./types"

/** Trecho sem acento/caixa; termo vazio casa com tudo. `term` já normalizado. */
export const matchesTerm = (text: string, term: string) => !term || normalizeText(text).includes(term)

export const sourceKeys = (options: SourceOptions) => Object.keys(options)

/** Origem com campos abre o 2º nível; sem campos é escolhida direto. */
export const hasFields = (options: SourceOptions, tipo: string) => Boolean(options[tipo]?.fields)

export const fieldsOf = (options: SourceOptions, tipo: string) => Object.entries(options[tipo]?.fields ?? {})

/** "Contato · Primeiro nome do contato", "Texto livre" ou `null` sem origem (ou origem desconhecida). */
export function currentSourceLabel(options: SourceOptions, value: SourcePick | undefined): string | null {
    if (!value) return null
    const option = options[value.tipo]
    if (!option) return null
    const field = option.fields?.[value.campo ?? ""]
    return field ? `${option.label} · ${field}` : option.label
}

export interface FieldHit {
    tipo: string
    campo: string
    fieldLabel: string
}

/**
 * Resultado da busca do painel: no 1º nível, as origens pelo rótulo e (com termo) os campos de
 * todas as origens; no 2º nível (`level`), só os campos daquela origem.
 */
export function searchSources(options: SourceOptions, query: string, level: string | null) {
    const term = normalizeText(query)
    const origins = sourceKeys(options).filter((tipo) => matchesTerm(options[tipo]!.label, term))
    const fieldHits: FieldHit[] = term
        ? sourceKeys(options).flatMap((tipo) =>
              fieldsOf(options, tipo)
                  .filter(([, fieldLabel]) => matchesTerm(fieldLabel, term))
                  .map(([campo, fieldLabel]) => ({ tipo, campo, fieldLabel })),
          )
        : []
    const levelFields = level ? fieldsOf(options, level).filter(([, fieldLabel]) => matchesTerm(fieldLabel, term)) : []
    const empty = level ? levelFields.length === 0 : origins.length + fieldHits.length === 0
    return { origins, fieldHits, levelFields, empty }
}

/** Todas as opções finais, na ordem: cada campo de cada origem e as origens sem campos. */
export function flattenSourceOptions(options: SourceOptions): SourceEntry[] {
    return sourceKeys(options).flatMap((tipo) => {
        const option = options[tipo]!
        if (!option.fields) return [{ key: tipo, tipo, label: option.label, icon: option.icon }]
        return Object.entries(option.fields).map(([campo, fieldLabel]) => ({ key: `${tipo}.${campo}`, tipo, campo, label: `${option.label} · ${fieldLabel}`, icon: option.icon }))
    })
}

/** Filtro da busca reduzida: mesmo critério do painel (trecho sem acento/caixa). */
export const filterSourceEntries = (entries: readonly SourceEntry[], query: string) => {
    const term = normalizeText(query)
    return entries.filter((entry) => matchesTerm(entry.label, term))
}
