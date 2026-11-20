import { z } from "zod"
import { COLOR_TOKENS } from "@/lib/constants/color-palette"
import { catalog, WILDCARD } from "@/lib/permissions/catalog"
import { missingScopeDependencies, SCOPE_NAMES } from "@/lib/permissions/scopes"

/**
 * Validação de perfil (cargo) — formulário e entrada da API (copiado do Smart Desk).
 *
 * Zod valida FORMA. O que depende do banco (slug duplicado, hierarquia e monotonicidade) fica
 * no serviço; o que depende do catálogo em git fica aqui, porque não precisa de I/O.
 *
 * Diferença do CRM: no lugar do interruptor `restricaoPorFilial`, `escopos` lista os escopos de
 * dados que o perfil restringe — só os definidos em `src/lib/permissions/scopes.ts`.
 *
 * `slug` está fora do schema porque é imutável no model e derivado do nome.
 */
export const objectIdSchema = z.string().regex(/^[0-9a-fA-F]{24}$/, "ID inválido")

const roleBaseSchema = z.object({
    nome: z.string().trim().min(1, "Nome é obrigatório").max(60, "Nome não pode exceder 60 caracteres"),

    descricao: z.string().trim().max(500, "Descrição não pode exceder 500 caracteres").optional().or(z.literal("")),

    cor: z.enum(COLOR_TOKENS as [string, ...string[]], {
        message: "Cor inválida. Use um token da paleta.",
    }),

    permissoes: z
        .array(
            z
                .string()
                // `: boolean` explícito: sem ele o TS infere um type predicate e o resolver do
                // react-hook-form deixa de casar com `string[]` da entrada do formulário.
                .refine((key): boolean => key === WILDCARD || catalog.isKnownKey(key), "Permissão desconhecida"),
        )
        .max(200, "Número máximo de permissões excedido"),

    escopos: z
        .array(z.enum(SCOPE_NAMES as unknown as [string, ...string[]], { message: "Escopo desconhecido" }))
        // Filiais são vínculos dentro de uma empresa: restringir filial exige restringir empresa.
        .refine((values): boolean => missingScopeDependencies(values).length === 0, "A restrição por filial exige a restrição por empresa"),

    /*
     * `posicao` NÃO está aqui. A hierarquia é a ordem da lista, definida arrastando, e quem a
     * escreve é `PUT /api/roles/reorder`. Perfil novo entra no pé da hierarquia.
     */
    ativo: z.boolean(),
})

export const roleSchema = roleBaseSchema

export const roleCreateSchema = roleBaseSchema

export const roleUpdateSchema = roleBaseSchema.partial()

/** Únicos campos editáveis do Administrador. Campos extras são recusados pela API. */
export const adminRoleUpdateSchema = roleBaseSchema.pick({ nome: true, descricao: true, cor: true }).partial().strict()

/** Corpo de `PUT /api/roles/[id]/members`: a lista COMPLETA de membros, não um delta. */
export const roleMembersSchema = z.object({
    membros: z.array(objectIdSchema).max(500, "Número máximo de membros excedido"),
})

/**
 * Corpo de `PUT /api/roles/reorder`: os perfis na ordem desejada, do mais alto para o mais
 * baixo. Aceita um SUBCONJUNTO — a rota redistribui entre esses ids as posições que eles já
 * ocupavam.
 */
export const roleReorderSchema = z.object({
    ordem: z
        .array(objectIdSchema)
        .min(2, "Informe ao menos dois perfis para reordenar")
        .max(500, "Número máximo de perfis excedido"),
})

export type RoleFormData = z.infer<typeof roleSchema>
export type RoleCreateData = z.infer<typeof roleCreateSchema>
export type RoleUpdateData = z.infer<typeof roleUpdateSchema>
export type RoleMembersData = z.infer<typeof roleMembersSchema>
export type RoleReorderData = z.infer<typeof roleReorderSchema>
