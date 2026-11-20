"use client"

import { useStoredPreference } from "@/hooks/useStoredPreference"

export type ProductView = "cards" | "lista"

const STORAGE_KEY = "crm:produtos:visao"
const parseView = (raw: string): ProductView => (raw === "lista" ? "lista" : "cards")

/** Cards ou Lista na tela de produtos, lembrado neste navegador (preferência de quem usa, não vai na URL). */
export function useProductView(): [ProductView, (view: ProductView) => void] {
    return useStoredPreference<ProductView>(STORAGE_KEY, "cards", parseView)
}
