import { z } from "zod"
import { LEGAL_NOTES_MAX, LEGAL_TEXT_MAX } from "./constants"

const legalText = (label: string) =>
    z
        .string({ error: `Informe ${label}` })
        .trim()
        .min(1, `Informe ${label}`)
        .max(LEGAL_TEXT_MAX, `O texto excede ${LEGAL_TEXT_MAX.toLocaleString("pt-BR")} caracteres`)

/** Publicação de uma nova versão (mesmo schema na tela e na API). */
export const legalPublishSchema = z.strictObject({
    termosDeUso: legalText("os termos de uso"),
    politicaPrivacidade: legalText("a política de privacidade"),
    notas: z.string().trim().max(LEGAL_NOTES_MAX, `Use no máximo ${LEGAL_NOTES_MAX} caracteres`).default(""),
})
export type LegalPublishInput = z.input<typeof legalPublishSchema>

/** Aceite: só a versão vigente vale. */
export const legalAcceptSchema = z.strictObject({ versao: z.number({ error: "Versão inválida" }).int("Versão inválida").positive("Versão inválida") })
