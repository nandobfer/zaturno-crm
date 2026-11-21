import { SLUG_REGEX } from "@/lib/companies/validation"
import { isReservedSlug } from "@/lib/companies/reserved-slugs"

const SLUG_MAX = 40

/**
 * Identificador sugerido a partir do nome da empresa (ZC-11): minúsculas, sem acento, hífen no lugar do resto, até 40
 * caracteres. Vazio quando o resultado não vale como slug (curto demais ou reservado) — a pessoa digita o seu.
 */
export function suggestCompanySlug(nome: string): string {
    const slug = nome
        .normalize("NFD")
        .replace(/[\u0300-\u036f]/g, "")
        .toLowerCase()
        .replace(/[^a-z0-9]+/g, "-")
        .replace(/^-+|-+$/g, "")
        .slice(0, SLUG_MAX)
        .replace(/-+$/g, "")
    return SLUG_REGEX.test(slug) && !isReservedSlug(slug) ? slug : ""
}
