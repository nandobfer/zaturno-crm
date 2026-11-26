"use client"

import { useState } from "react"

let counter = 0
const nextKey = () => `k${++counter}`
const fit = (keys: readonly string[], length: number) => Array.from({ length }, (_, index) => keys[index] ?? nextKey())

/**
 * Chaves estáveis para os itens de uma lista editável sem id próprio: remover o 2º item anima a saída
 * DELE (e não a do último). `add`/`remove` acompanham as mudanças feitas pela própria lista; se o
 * tamanho mudar por fora (ex.: o formulário recarregou o salvo), as chaves são ajustadas no render.
 */
export function useStableKeys(length: number) {
    const [keys, setKeys] = useState<string[]>(() => fit([], length))
    const list = keys.length === length ? keys : fit(keys, length)
    if (list !== keys) setKeys(list)
    return {
        list,
        add: () => setKeys((current) => [...current, nextKey()]),
        remove: (index: number) => setKeys((current) => current.filter((_, position) => position !== index)),
    }
}
