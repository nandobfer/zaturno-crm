import { z } from "zod"
import { PASSWORD_MISMATCH_ISSUE, passwordFields, passwordsMatch } from "@/features/auth/schemas"
import { userInputSchema } from "@/features/users/schemas"

/** Schemas da tela Usuários da empresa (ZC-17) — os MESMOS na API e nos formulários. */

const objectId = z.string().regex(/^[a-f0-9]{24}$/, "Identificador inválido")

/** Vínculo com ESTA empresa: perfis nela (ao menos um), regionais e filiais dela. */
export const companyUserLinkFields = {
    cargos: z.array(objectId).min(1, "Escolha ao menos um perfil"),
    filiais: z.array(objectId),
    regionais: z.array(objectId),
}

export const companyUserLookupSchema = z.object({ email: userInputSchema.shape.email })
export type CompanyUserLookupInput = z.infer<typeof companyUserLookupSchema>

/** Vincular uma conta que já existe (pelo e-mail). */
export const companyUserLinkSchema = companyUserLookupSchema.extend(companyUserLinkFields)
export type CompanyUserLinkInput = z.infer<typeof companyUserLinkSchema>

/** Editar o vínculo com esta empresa (perfis, regionais e filiais). */
export const companyUserLinkUpdateSchema = z.object(companyUserLinkFields)
export type CompanyUserLinkUpdate = z.infer<typeof companyUserLinkUpdateSchema>

/** Cadastrar quem ainda não tem conta: dados, senha inicial e o vínculo com esta empresa. */
export const companyUserCreateSchema = userInputSchema
    .pick({ nome: true, email: true, telefone: true })
    .extend(companyUserLinkFields)
    .extend(passwordFields)
    .refine(passwordsMatch, PASSWORD_MISMATCH_ISSUE)
export type CompanyUserCreateInput = z.infer<typeof companyUserCreateSchema>
export type CompanyUserCreateValues = z.input<typeof companyUserCreateSchema>
