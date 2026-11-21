import { landingContentSchema, type LandingContent, type LandingContentInput } from "../schemas"

/** Mesmo conteúdo? Comparação estável: o schema devolve as chaves sempre na mesma ordem (e já sem espaços nas pontas). */
export function sameLandingContent(a: LandingContent | LandingContentInput, b: LandingContent | LandingContentInput): boolean {
    const left = landingContentSchema.safeParse(a)
    const right = landingContentSchema.safeParse(b)
    if (!left.success || !right.success) return false
    return JSON.stringify(left.data) === JSON.stringify(right.data)
}
