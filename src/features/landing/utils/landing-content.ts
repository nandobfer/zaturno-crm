import { sameContentBySchema } from "@nandobfer/integracoes/landing"
import { landingContentSchema, type LandingContent, type LandingContentInput } from "../schemas"

/** Mesmo conteúdo? Comparação estável: o schema devolve as chaves sempre na mesma ordem (e já sem espaços nas pontas). */
export function sameLandingContent(a: LandingContent | LandingContentInput, b: LandingContent | LandingContentInput): boolean {
    return sameContentBySchema(landingContentSchema, a, b)
}
