import Fuse from "fuse.js"
import { iconRegistry } from "@/components/zaturno/icons/registry"
import { LEGACY_COMPANY_ICONS, type LucideIconName } from "@/lib/companies/identity"
import { LUCIDE_ICON_NAMES } from "@/lib/companies/lucide-icon-names"

/**
 * Catálogo do seletor de ícone da empresa (ZC-22): todos os ícones do lucide, com o nome em pt-BR quando há um
 * (apelidos antigos e registro do Design System) e, nos demais, o nome do lucide legível. Os 10 ícones de antes
 * vêm primeiro; o resto em ordem alfabética.
 */

export interface CompanyIconOption {
    name: LucideIconName
    /** Nome acessível e dica do botão. */
    label: string
    /** Termos extras da busca (pt-BR do registro do DS). */
    terms: readonly string[]
}

const capitalize = (text: string) => text.charAt(0).toUpperCase() + text.slice(1)

/** "shopping-bag" → "Shopping bag". */
export function humanizeIconName(name: string): string {
    return capitalize(name.replace(/-/g, " "))
}

const REGISTRY_TERMS: Partial<Record<string, readonly string[]>> = Object.fromEntries(
    Object.entries(iconRegistry).map(([name, definition]) => [name, definition.terms as readonly string[]]),
)

function buildCatalog(): CompanyIconOption[] {
    const legacy = Object.values(LEGACY_COMPANY_ICONS)
    const legacyLabels = new Map<string, string>(legacy.map((icon) => [icon.name, icon.label]))
    const option = (name: LucideIconName): CompanyIconOption => {
        const terms = REGISTRY_TERMS[name] ?? []
        const label = legacyLabels.get(name) ?? (terms[0] ? capitalize(terms[0]) : humanizeIconName(name))
        return { name, label, terms }
    }
    const first = legacy.map((icon) => option(icon.name))
    const rest = LUCIDE_ICON_NAMES.filter((name) => !legacyLabels.has(name)).map(option)
    return [...first, ...rest]
}

export const COMPANY_ICON_OPTIONS: readonly CompanyIconOption[] = buildCatalog()

const fuse = new Fuse(COMPANY_ICON_OPTIONS, {
    keys: [
        { name: "label", weight: 2 },
        { name: "terms", weight: 1.5 },
        { name: "name", weight: 1 },
    ],
    threshold: 0.3,
    ignoreLocation: true,
    ignoreDiacritics: true,
})

/** Busca tolerante a erro de digitação pelo nome em pt-BR, pelos termos e pelo nome do lucide; vazio = tudo. */
export function searchCompanyIcons(term: string): readonly CompanyIconOption[] {
    const query = term.trim()
    if (!query) return COMPANY_ICON_OPTIONS
    return fuse.search(query).map((result) => result.item)
}

/** Opção do valor gravado (apelido antigo resolvido para o ícone do lucide). */
export function companyIconOption(name: LucideIconName): CompanyIconOption {
    return COMPANY_ICON_OPTIONS.find((option) => option.name === name) ?? COMPANY_ICON_OPTIONS[0]!
}
