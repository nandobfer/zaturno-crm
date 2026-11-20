import { COMPANY_NAV_ITEMS } from "@/features/layout/navigation"

export interface CrmScreen {
    /** Rota do CRM sem o slug da empresa (`/funil`). */
    href: string
    label: string
}

/** Telas do menu do CRM que uma aula pode ensinar. */
export const CRM_SCREENS: readonly CrmScreen[] = COMPANY_NAV_ITEMS.map((item) => ({ href: item.href, label: item.label }))

const KNOWN = new Set(CRM_SCREENS.map((screen) => screen.href))

/** Mantém só rotas conhecidas, sem repetir. */
export const sanitizeScreens = (hrefs: readonly string[]): string[] => [...new Set(hrefs.filter((href) => KNOWN.has(href)))]

export function screensLabel(hrefs: readonly string[]): string {
    if (hrefs.length === 0) return "Visão geral"
    return hrefs.map((href) => CRM_SCREENS.find((screen) => screen.href === href)?.label ?? href).join(", ")
}
