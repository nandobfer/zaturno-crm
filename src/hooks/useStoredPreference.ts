"use client"

import { useCallback, useMemo, useSyncExternalStore } from "react"

/**
 * Preferência de quem usa, lembrada NESTE navegador (`localStorage`; não vai na URL): visão
 * Cards/Lista de produtos, Kanban/Lista e colunas do funil, itens por página. Abas abertas se
 * atualizam juntas. Se o navegador bloquear o `localStorage` (modo privado), vale só em memória.
 */

const CHANGE_EVENT = "crm:stored-preference-change"
const memory = new Map<string, string>()

function subscribe(onChange: () => void): () => void {
    window.addEventListener("storage", onChange)
    window.addEventListener(CHANGE_EVENT, onChange)
    return () => {
        window.removeEventListener("storage", onChange)
        window.removeEventListener(CHANGE_EVENT, onChange)
    }
}

/** Texto guardado (localStorage, ou a memória quando o navegador bloqueia o localStorage). */
export function readStoredPreference(key: string): string | null {
    return readRaw(key)
}

function readRaw(key: string): string | null {
    try {
        return window.localStorage.getItem(key)
    } catch {
        return memory.get(key) ?? null
    }
}

export function writeStoredPreference(key: string, raw: string) {
    try {
        window.localStorage.setItem(key, raw)
    } catch {
        memory.set(key, raw)
    }
    window.dispatchEvent(new Event(CHANGE_EVENT))
}

/**
 * `parse` recebe o texto guardado e devolve o valor (ou `null` = inválido → `fallback`).
 * `serialize` padrão: `String(value)`.
 */
export function useStoredPreference<T>(key: string, fallback: T, parse: (raw: string) => T | null, serialize: (value: T) => string = String): [T, (value: T) => void] {
    const raw = useSyncExternalStore(
        subscribe,
        () => readRaw(key),
        () => null,
    )
    const value = useMemo(() => (raw === null ? fallback : (parse(raw) ?? fallback)), [raw, fallback, parse])
    const select = useCallback((next: T) => writeStoredPreference(key, serialize(next)), [key, serialize])
    return [value, select]
}
