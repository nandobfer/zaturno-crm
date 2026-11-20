"use client"

import { useParams } from "next/navigation"

/** Slug da empresa da rota atual (`/[slug]/...`). As APIs de empresa usam `/{slug}/...`. */
export function useCompanySlug(): string {
    const params = useParams<{ slug?: string }>()
    return params?.slug ?? ""
}
