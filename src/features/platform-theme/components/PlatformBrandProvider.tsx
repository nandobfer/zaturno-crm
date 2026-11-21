"use client"

import { createContext, useContext, type ReactNode } from "react"
import { DEFAULT_PLATFORM_BRAND_URLS, type PlatformBrandUrls } from "@/lib/platform-theme/assets"

const PlatformBrandContext = createContext<PlatformBrandUrls>(DEFAULT_PLATFORM_BRAND_URLS)

/** Logos e ícones da plataforma (integração Tema), resolvidos no layout raiz. Sem provider: os de fábrica. */
export function PlatformBrandProvider({ urls, children }: { urls: PlatformBrandUrls; children: ReactNode }) {
    return <PlatformBrandContext.Provider value={urls}>{children}</PlatformBrandContext.Provider>
}

export const usePlatformBrand = () => useContext(PlatformBrandContext)
