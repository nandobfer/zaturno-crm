import { z } from "zod"
import { forbiddenCompanyKeys } from "@/lib/permissions/company-role-tree"
import { objectIdSchema, roleSchema } from "@/features/roles/schemas/role.schema"

/**
 * Perfil da EMPRESA (ZC-26) — o mesmo formulário e a mesma API: o schema do perfil global, com duas regras a mais
 * que não dependem de I/O:
 * - sempre restringe `empresa` (um perfil dado pela empresa nunca abre outra empresa);
 * - nunca guarda `*` nem chaves de Administração/Integrações.
 * O que depende do banco (slug repetido, hierarquia, chaves que quem edita não tem) fica no serviço.
 */
const companyRoleBase = roleSchema.extend({
    escopos: roleSchema.shape.escopos.refine((values): boolean => values.includes("empresa"), "Perfis da empresa sempre restringem o acesso à empresa"),
    permissoes: roleSchema.shape.permissoes.refine(
        (values): boolean => forbiddenCompanyKeys(values).length === 0,
        "Perfis da empresa não podem ter permissões de Administração ou Integrações",
    ),
})

export const companyRoleSchema = companyRoleBase
export const companyRoleCreateSchema = companyRoleBase
export const companyRoleUpdateSchema = companyRoleBase.partial()

/** Corpo de `PUT /api/{slug}/roles/reorder`: perfis da empresa do mais alto para o mais baixo (subconjunto aceito). */
export const companyRoleReorderSchema = z.object({
    ordem: z.array(objectIdSchema).min(2, "Informe ao menos dois perfis para reordenar").max(500, "Número máximo de perfis excedido"),
})

export type CompanyRoleFormData = z.infer<typeof companyRoleSchema>
export type CompanyRoleCreateData = z.infer<typeof companyRoleCreateSchema>
export type CompanyRoleUpdateData = z.infer<typeof companyRoleUpdateSchema>
