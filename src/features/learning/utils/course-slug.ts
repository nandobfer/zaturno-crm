import { SLUG_REGEX } from "@/lib/companies/validation"
import { RESERVED_COURSE_SLUGS } from "../constants"

/** Mesmo formato do endereço das empresas: 3 a 40 letras minúsculas, números e hífen, sem hífen nas pontas. */
export const COURSE_SLUG_REGEX = SLUG_REGEX
export const COURSE_SLUG_MAX = 40

export function slugifyCourseTitle(titulo: string): string {
    return titulo
        .normalize("NFD")
        .replace(/[\u0300-\u036f]/g, "")
        .toLowerCase()
        .trim()
        .replace(/[^a-z0-9]+/g, "-")
        .replace(/^-+|-+$/g, "")
        .slice(0, COURSE_SLUG_MAX)
        .replace(/-+$/g, "")
}

export function isReservedCourseSlug(slug: string): boolean {
    return (RESERVED_COURSE_SLUGS as readonly string[]).includes(slug)
}

/** Mensagem de erro do endereço, ou `null` quando é válido (reservado e formato; a unicidade é do servidor). */
export function courseSlugError(slug: string): string | null {
    if (!slug) return "Informe o endereço."
    if (!COURSE_SLUG_REGEX.test(slug)) return "Use de 3 a 40 letras minúsculas, números ou hífen, sem começar ou terminar com hífen."
    if (isReservedCourseSlug(slug)) return "Este endereço é reservado. Escolha outro."
    return null
}

/**
 * Endereço sugerido a partir do título. Se já existir (ou for reservado), recebe o sufixo `-2`, `-3`…
 * dentro do limite de 40 caracteres. Título que não gera um endereço válido devolve `""`.
 */
export function suggestCourseSlug(titulo: string, existing: Iterable<string> = []): string {
    const base = slugifyCourseTitle(titulo)
    if (!base) return ""
    const taken = new Set(existing)
    const isFree = (candidate: string) => !taken.has(candidate) && !isReservedCourseSlug(candidate)
    if (isFree(base)) return base
    for (let n = 2; n < 1000; n += 1) {
        const suffix = `-${n}`
        const candidate = `${base.slice(0, COURSE_SLUG_MAX - suffix.length).replace(/-+$/g, "")}${suffix}`
        if (isFree(candidate)) return candidate
    }
    return ""
}
