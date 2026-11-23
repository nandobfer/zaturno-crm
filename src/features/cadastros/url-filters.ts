/**
 * Filtros de lista na URL: codecs e (de)serialização, sem DOM e sem React.
 *
 * Moram fora do hook (`hooks/useUrlFilters.ts`, `"use client"`) porque as telas declaram o schema dos filtros em
 * arquivos puros (`*-filters.ts`), que também são lidos pelo servidor — é o caso do catálogo de rotas dos guias
 * (ZC-24). Importar um símbolo de um módulo `"use client"` a partir do servidor transforma o export em referência
 * de cliente, e o build falha em "Collecting page data" (`urlFilterCodecs.string is not a function`).
 */

export interface UrlFilterCodec<T> {
    parse: (raw: string | null, fallback: T) => T
    serialize: (value: T) => string
}

export type UrlFilterSchema<T extends object> = {
    [K in keyof T]: UrlFilterCodec<T[K]>
}

function allowedValue<T extends string>(value: string, allowed?: readonly T[]): value is T {
    return !allowed || allowed.includes(value as T)
}

export const urlFilterCodecs = {
    string<T extends string = string>(allowed?: readonly T[]): UrlFilterCodec<T> {
        return {
            parse: (raw, fallback) => (raw !== null && allowedValue(raw, allowed) ? raw : fallback),
            serialize: (value) => value,
        }
    },

    strings<T extends string = string>(allowed?: readonly T[]): UrlFilterCodec<T[]> {
        return {
            parse: (raw, fallback) => {
                if (raw === null) return fallback
                if (!raw) return []

                return raw
                    .split(",")
                    .map((value) => value.trim())
                    .filter((value): value is T => Boolean(value) && allowedValue(value, allowed))
            },
            serialize: (value) => value.join(","),
        }
    },

    booleans(): UrlFilterCodec<boolean[]> {
        return {
            parse: (raw, fallback) => {
                if (raw === null) return fallback
                if (!raw) return []

                return raw
                    .split(",")
                    .map((value) => value.trim())
                    .filter((value) => value === "true" || value === "false")
                    .map((value) => value === "true")
            },
            serialize: (value) => value.map(String).join(","),
        }
    },
}

function valuesEqual(left: unknown, right: unknown): boolean {
    if (Array.isArray(left) && Array.isArray(right)) {
        return left.length === right.length && left.every((value, index) => value === right[index])
    }

    return left === right
}

export function parseUrlFilters<T extends object>(
    search: string,
    defaults: T,
    schema: UrlFilterSchema<T>,
): T {
    const params = new URLSearchParams(search)
    const parsed = { ...defaults }

    for (const key of Object.keys(schema) as Array<keyof T>) {
        parsed[key] = schema[key].parse(params.get(String(key)), defaults[key])
    }

    return parsed
}

export function serializeUrlFilters<T extends object>(
    search: string,
    values: T,
    defaults: T,
    schema: UrlFilterSchema<T>,
): string {
    const params = new URLSearchParams(search)

    for (const key of Object.keys(schema) as Array<keyof T>) {
        const param = String(key)
        params.delete(param)

        if (!valuesEqual(values[key], defaults[key])) {
            params.set(param, schema[key].serialize(values[key]))
        }
    }

    return params.toString()
}

export function serializeAllUrlFilters<T extends object>(
    values: T,
    schema: UrlFilterSchema<T>,
): string {
    const params = new URLSearchParams()

    for (const key of Object.keys(schema) as Array<keyof T>) {
        params.set(String(key), schema[key].serialize(values[key]))
    }

    return params.toString()
}
