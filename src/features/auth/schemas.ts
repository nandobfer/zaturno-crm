import { z } from "zod"
import { ownCompanySchema } from "@/features/companies/schemas"

/** Schemas da entrada (login), do autocadastro e da senha inicial (API e formulários). */

export const PASSWORD_MIN_LENGTH = 8
export const SIGN_IN_EMPTY_MESSAGE = "Informe o e-mail e a senha."
export const PASSWORD_MISMATCH_MESSAGE = "As senhas não conferem."

export const emailSchema = z.string().trim().toLowerCase().email("E-mail inválido").max(100, "Máximo de 100 caracteres")

export const passwordSchema = z
    .string()
    .min(PASSWORD_MIN_LENGTH, `A senha precisa ter no mínimo ${PASSWORD_MIN_LENGTH} caracteres`)
    .max(200, "Senha longa demais")

/** Campos de senha + confirmação (cadastro individual pelo admin e autocadastro). */
export const passwordFields = { senha: passwordSchema, confirmarSenha: z.string() }

/** As duas senhas iguais? Use com `PASSWORD_MISMATCH_ISSUE` no `.refine` (erro no campo de confirmação). */
export const passwordsMatch = (value: { senha: string; confirmarSenha: string }) => value.senha === value.confirmarSenha
export const PASSWORD_MISMATCH_ISSUE = { message: PASSWORD_MISMATCH_MESSAGE, path: ["confirmarSenha"] }

/**
 * Como a pessoa cadastrada pela administração vai entrar (ZC-82): `convite` (conta sem senha + e-mail com o link para
 * ela definir a própria senha, módulo Autenticação) ou `senha` (senha inicial definida por quem cadastra). Ausente na
 * API vale `senha`, o comportamento de antes.
 */
export const ACCESS_MODES = ["convite", "senha"] as const
export type AccessMode = (typeof ACCESS_MODES)[number]

/** Campos do acesso no cadastro pela administração: a senha só vale (e só é exigida) no modo `senha`. */
export const accessFields = {
    acesso: z.enum(ACCESS_MODES).default("senha"),
    senha: z.string().max(200, "Senha longa demais").default(""),
    confirmarSenha: z.string().default(""),
}

/** `superRefine` dos campos do acesso: no modo `senha`, as mesmas regras da senha inicial (mínimo e confirmação). */
export function refineAccess(value: { acesso: AccessMode; senha: string; confirmarSenha: string }, ctx: z.RefinementCtx): void {
    if (value.acesso !== "senha") return
    const senha = passwordSchema.safeParse(value.senha)
    if (!senha.success) ctx.addIssue({ code: "custom", message: senha.error.issues[0]?.message ?? "Senha inválida", path: ["senha"], input: value.senha })
    else if (!passwordsMatch(value)) ctx.addIssue({ code: "custom", message: PASSWORD_MISMATCH_MESSAGE, path: ["confirmarSenha"], input: value.confirmarSenha })
}

/** Entrada: campos vazios → "Informe o e-mail e a senha."; o resto vira "E-mail ou senha inválidos.". */
export const signInSchema = z.object({
    email: z.string().trim().toLowerCase().min(1, SIGN_IN_EMPTY_MESSAGE),
    senha: z.string().min(1, SIGN_IN_EMPTY_MESSAGE),
})
export type SignInInput = z.infer<typeof signInSchema>

export const TERMS_REQUIRED_MESSAGE = "Aceite os termos de uso e a política de privacidade para criar a conta."

/** Campos da conta no autocadastro (aba Usuário do `/sign-up`). */
const signUpUserFields = {
    nome: z.string().trim().min(2, "Informe ao menos 2 caracteres").max(100, "Máximo de 100 caracteres"),
    email: emailSchema,
    ...passwordFields,
    aceiteTermos: z.boolean().refine((value) => value, TERMS_REQUIRED_MESSAGE),
    versaoTermos: z.number().int().positive(TERMS_REQUIRED_MESSAGE),
}

/**
 * Conta do autocadastro: nome, e-mail, senha e confirmação, mais o aceite da versão vigente dos termos de uso e da
 * política de privacidade (ZC-9; o servidor confere a versão). O celular fica para o "Meu perfil".
 */
export const signUpSchema = z.object(signUpUserFields).refine(passwordsMatch, PASSWORD_MISMATCH_ISSUE)
export type SignUpInput = z.infer<typeof signUpSchema>

/**
 * Autocadastro com a empresa (ZC-11, `POST /api/auth/register`): a aba Empresa (`empresa.nome`, `empresa.slug`) e a aba
 * Usuário (os campos de `signUpSchema`). Empresa e conta nascem juntas e já vinculadas.
 */
export const signUpWithCompanySchema = z
    .object({ empresa: ownCompanySchema, ...signUpUserFields })
    .refine(passwordsMatch, PASSWORD_MISMATCH_ISSUE)
export type SignUpWithCompanyInput = z.infer<typeof signUpWithCompanySchema>
