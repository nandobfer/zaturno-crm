import { z } from "zod"
import { HEX_COLOR_REGEX, SLUG_REGEX } from "@/lib/companies/validation"
import { isReservedSlug } from "@/lib/companies/reserved-slugs"
import { COMPANY_DESCRIPTION_MAX, COMPANY_MENUS } from "@/lib/companies/identity"
import { isCompanyIconId } from "@/lib/companies/icon-catalog"

/** Schemas de empresa e filial — os MESMOS na API e nos formulários (mensagens pt-BR). */

const hexColor = z.string().trim().regex(HEX_COLOR_REGEX, "Cor inválida: use o formato #RRGGBB")

export const companySlugSchema = z
    .string()
    .trim()
    .toLowerCase()
    .regex(SLUG_REGEX, "Use de 3 a 40 letras minúsculas, números ou hífen, sem começar ou terminar com hífen")
    .refine((slug) => !isReservedSlug(slug), "Este identificador é reservado pelo sistema")

/** Aba Dados do cadastro. */
export const companyDataSchema = z.object({
    nome: z.string().trim().min(2, "Informe ao menos 2 caracteres").max(120, "Máximo de 120 caracteres"),
    slug: companySlugSchema,
    ativa: z.boolean(),
})
export type CompanyDataInput = z.infer<typeof companyDataSchema>

/** Empresa criada pela própria pessoa (aba Empresa do `/sign-up` e "Crie sua empresa", ZC-11): nasce ativa. */
export const ownCompanySchema = companyDataSchema.omit({ ativa: true })
export type OwnCompanyInput = z.infer<typeof ownCompanySchema>

/** Aba Tema do cadastro (#189). Logo e capa têm rotas próprias. */
export const companyThemeSchema = z.object({
    corPrimaria: hexColor,
    corSecundaria: hexColor.nullable(),
    descricao: z.string().trim().max(COMPANY_DESCRIPTION_MAX, `Máximo de ${COMPANY_DESCRIPTION_MAX} caracteres`),
    // ZC-22: qualquer ícone do lucide ou um apelido antigo (sem enum: a lista tem mais de 2 mil nomes). O `: boolean`
    // evita o predicado de tipo inferido: entrada e saída ficam `string`, como o react-hook-form espera.
    icone: z
        .string()
        .refine((icone): boolean => isCompanyIconId(icone), { message: "Ícone inválido" })
        .describe("Nome do ícone do lucide em kebab-case (ex.: building-2, store, tractor) ou um dos apelidos antigos (predio, loja, carro, caminhao, trator, broto, trigo, armazem, fabrica, carrinho)"),
    menu: z.enum(COMPANY_MENUS, { message: "Fundo do menu inválido" }),
})
export type CompanyThemeInput = z.infer<typeof companyThemeSchema>

/** Criação: os dados e, opcionalmente, o tema (sem tema, valem os padrões do cadastro). */
export const companyInputSchema = companyDataSchema.extend(companyThemeSchema.partial().shape)
export type CompanyInput = z.infer<typeof companyInputSchema>

export const companyUpdateSchema = companyInputSchema.partial()
export type CompanyUpdate = z.infer<typeof companyUpdateSchema>

/**
 * Cadastro da PRÓPRIA empresa (ZC-17, `PATCH /api/{slug}/company`): dados e tema, nunca "Empresa ativa" — o campo
 * enviado é descartado (fica na Administração).
 */
export const ownCompanyUpdateSchema = companyUpdateSchema.omit({ ativa: true })
export type OwnCompanyUpdate = z.infer<typeof ownCompanyUpdateSchema>

export const UF_LIST = [
    "AC", "AL", "AP", "AM", "BA", "CE", "DF", "ES", "GO", "MA", "MT", "MS", "MG", "PA", "PB", "PR", "PE", "PI", "RJ", "RN",
    "RS", "RO", "RR", "SC", "SP", "SE", "TO",
] as const

const branchBaseSchema = z.object({
    codigo: z
        .string()
        .trim()
        .min(1, "Informe o código")
        .max(20, "Máximo de 20 caracteres")
        .transform((value) => value.toUpperCase()),
    nome: z.string().trim().min(2, "Informe ao menos 2 caracteres").max(120, "Máximo de 120 caracteres"),
    cidade: z.string().trim().max(120, "Máximo de 120 caracteres"),
    uf: z.enum(UF_LIST, { message: "UF inválida" }),
    regionalId: z.string().regex(/^[a-f0-9]{24}$/, "Regional inválida").nullable(),
    /** Endereço e coordenadas: opcionais; latitude e longitude andam juntas. */
    // Sem `.default()`: no PATCH (parcial) um campo ausente não pode apagar o valor gravado.
    endereco: z.string().trim().max(300, "Máximo de 300 caracteres").optional(),
    latitude: z.number({ message: "Latitude inválida" }).min(-90, "Latitude inválida").max(90, "Latitude inválida").nullable().optional(),
    longitude: z.number({ message: "Longitude inválida" }).min(-180, "Longitude inválida").max(180, "Longitude inválida").nullable().optional(),
    ativa: z.boolean(),
})

const coordinatesTogether = (value: { latitude?: number | null; longitude?: number | null }) =>
    (value.latitude === undefined && value.longitude === undefined) || (value.latitude === null) === (value.longitude === null)
const COORDINATES_MESSAGE = { message: "Informe latitude e longitude juntas", path: ["longitude"] }

export const branchInputSchema = branchBaseSchema.refine(coordinatesTogether, COORDINATES_MESSAGE)
export type BranchInput = z.input<typeof branchInputSchema>
export type BranchData = z.output<typeof branchInputSchema>

export const branchUpdateSchema = branchBaseSchema.partial().refine(coordinatesTogether, COORDINATES_MESSAGE)

export const regionInputSchema = z.object({
    codigo: z
        .string()
        .trim()
        .min(1, "Informe o código")
        .max(20, "Máximo de 20 caracteres")
        .transform((value) => value.toUpperCase()),
    nome: z.string().trim().min(2, "Informe ao menos 2 caracteres").max(60, "Máximo de 60 caracteres"),
    ativa: z.boolean(),
})
export type RegionInput = z.input<typeof regionInputSchema>
export type RegionData = z.output<typeof regionInputSchema>

export const regionUpdateSchema = regionInputSchema.partial()

/** Enquadramento da capa: ponto em % (0 a 100) que fica visível no cartão 3:1. */
export const coverFocusSchema = z.object({
    focoX: z.number().min(0, "Enquadramento inválido").max(100, "Enquadramento inválido"),
    focoY: z.number().min(0, "Enquadramento inválido").max(100, "Enquadramento inválido"),
})
export type CoverFocus = z.infer<typeof coverFocusSchema>

export const LOGO_MAX_BYTES = 1024 * 1024
export const LOGO_TYPES: Record<string, string> = { "image/png": "png", "image/jpeg": "jpg", "image/svg+xml": "svg", "image/webp": "webp" }
