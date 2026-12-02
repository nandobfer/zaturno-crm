import { z } from "zod"
import { normalizePhone } from "@/features/clients/utils/phone"
import { ACCESS_MODES, accessFields, refineAccess, type AccessMode } from "@/features/auth/schemas"
import { MAX_PHOTO_BYTES, PHOTO_INVALID, PHOTO_MIMES } from "./constants"

/** Schemas de usuário (API e formulários). */

const objectId = z.string().regex(/^[a-f0-9]{24}$/, "Identificador inválido")

/**
 * Celular do usuário (obrigatório): serve para o WhatsApp. Aceita o
 * texto mascarado da tela e sai em E.164 só com dígitos (`5544999998888`), como `users.telefone`.
 */
export const celularSchema = z
    .string()
    .trim()
    .min(1, "Informe o celular")
    .refine((value) => normalizePhone(value).whatsappValido, "Informe um celular com DDD (WhatsApp)")
    .transform((value) => normalizePhone(value).e164!)

export const userCompanyLinkSchema = z.object({
    companyId: objectId,
    filiais: z.array(objectId),
    /** Regionais da empresa: dão acesso a todas as filiais delas. */
    regionais: z.array(objectId),
    /**
     * Perfis NESTA empresa (ZC-17): substituem os perfis globais dentro dela; vazio = usa os globais. Ausente na
     * API = mantém os perfis atuais do vínculo.
     */
    cargos: z.array(objectId).optional(),
})

export const userCompanyLinksSchema = z
    .array(userCompanyLinkSchema)
    .refine((links) => new Set(links.map((link) => link.companyId)).size === links.length, "Empresa repetida nos vínculos")

export const userInputSchema = z.object({
    nome: z.string().trim().min(2, "Informe ao menos 2 caracteres").max(100, "Máximo de 100 caracteres"),
    email: z.string().trim().toLowerCase().email("E-mail inválido").max(100, "Máximo de 100 caracteres"),
    telefone: celularSchema,
    ativo: z.boolean(),
    cargos: z.array(objectId),
    empresas: userCompanyLinksSchema,
})
export type UserInput = z.infer<typeof userInputSchema>

/**
 * Cadastro individual pelo admin: os dados do usuário + o acesso (ZC-82): convite por e-mail (sem senha) ou senha
 * inicial (mín. 8) e confirmação.
 */
export const userCreateSchema = userInputSchema.extend(accessFields).superRefine(refineAccess)
export type UserCreateInput = z.infer<typeof userCreateSchema>
/** Valores do formulário de usuário (acesso e senha só valem ao cadastrar). */
export type UserFormValues = UserInput & { acesso: AccessMode; senha: string; confirmarSenha: string }

export const userUpdateSchema = userInputSchema.omit({ email: true }).partial()
export type UserUpdate = z.infer<typeof userUpdateSchema>

/** Teto de pessoas (e-mails válidos e únicos) por cadastro em lote: cabe numa requisição, sem fila. */
export const BATCH_CREATE_LIMIT = 200

/** Acessos do cadastro em lote: os mesmos para a lista inteira, com ao menos um perfil. */
const batchAccessSchema = z.object({
    cargos: z.array(objectId).min(1, "Escolha ao menos um perfil"),
    empresas: userCompanyLinksSchema,
    /** ZC-82: `convite` (contas sem senha, convites enviados em segundo plano) ou `senha` (senha temporária por pessoa). */
    acesso: z.enum(ACCESS_MODES).default("senha"),
})

/** Cadastro em lote (revisão e envio): a lista colada como texto, uma pessoa por linha. */
export const batchCreateSchema = batchAccessSchema.extend({
    texto: z.string().max(60_000, "Lista grande demais. Divida em partes menores").refine((value) => value.trim() !== "", "Cole ao menos uma pessoa"),
})
export type BatchCreateInput = z.infer<typeof batchCreateSchema>

/** "Tentar de novo": cria de novo só os usuários que falharam. */
export const batchRetrySchema = batchAccessSchema.extend({
    pessoas: z
        .array(userInputSchema.pick({ nome: true, email: true, telefone: true }))
        .min(1, "Ninguém para cadastrar de novo")
        .max(BATCH_CREATE_LIMIT, `No máximo ${BATCH_CREATE_LIMIT} pessoas por vez`),
})
export type BatchRetryInput = z.infer<typeof batchRetrySchema>

/** "Meu perfil" › Dados gerais (#298): só nome e celular; o e-mail é o login e não muda aqui. */
export const myProfileSchema = z.object({
    nome: userInputSchema.shape.nome,
    telefone: celularSchema,
})
export type MyProfileInput = z.input<typeof myProfileSchema>
export type MyProfileData = z.output<typeof myProfileSchema>

/** Foto do perfil: `presign` devolve o PUT assinado; `confirm` grava a chave enviada. */
export const photoPresignSchema = z.object({
    acao: z.literal("presign"),
    mimeType: z.enum(PHOTO_MIMES, { message: PHOTO_INVALID }),
    tamanho: z.number().int().positive().max(MAX_PHOTO_BYTES, PHOTO_INVALID),
})
export const photoConfirmSchema = z.object({ acao: z.literal("confirm"), key: z.string().min(1).max(300) })
export const photoBodySchema = z.discriminatedUnion("acao", [photoPresignSchema, photoConfirmSchema])
export type PhotoPresign = z.infer<typeof photoPresignSchema>
export type PhotoConfirm = z.infer<typeof photoConfirmSchema>
