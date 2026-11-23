import { LUCIDE_ICON_NAMES, type LucideIconName } from "./lucide-icon-names"
import { FALLBACK_COMPANY_ICON_NAME, LEGACY_COMPANY_ICONS, isLegacyCompanyIcon } from "./icon-aliases"
import type { CompanyIcon } from "./identity"

/**
 * Validação do ícone da empresa contra a lista do lucide (ZC-22). Módulo puro (cliente e servidor), usado pelo
 * schema, pelo model, pelo seletor do cadastro e pelo pedaço sob demanda do `CompanyIconGlyph` — nunca pela casca.
 */

const LUCIDE_NAMES: ReadonlySet<string> = new Set(LUCIDE_ICON_NAMES)

export function isLucideIconName(value: string): value is LucideIconName {
    return LUCIDE_NAMES.has(value)
}

/** Valor aceito no cadastro: apelido antigo ou nome de ícone do lucide. */
export function isCompanyIconId(value: unknown): value is CompanyIcon {
    return typeof value === "string" && (isLegacyCompanyIcon(value) || isLucideIconName(value))
}

/** Nome do lucide a desenhar: apelido vira o ícone dele; valor desconhecido (ou ausente) vira o prédio. */
export function resolveCompanyIconName(id: string | null | undefined): LucideIconName {
    if (!id) return FALLBACK_COMPANY_ICON_NAME
    if (isLegacyCompanyIcon(id)) return LEGACY_COMPANY_ICONS[id].name
    return isLucideIconName(id) ? id : FALLBACK_COMPANY_ICON_NAME
}
