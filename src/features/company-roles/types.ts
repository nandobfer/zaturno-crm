import type { IRole } from "@/features/roles/types"

/**
 * Origem do perfil na lista da empresa (ZC-26):
 * - `dono`: o perfil de referência de quem criou a empresa — o mais alto dela no vínculo; sem ele, o global mais alto
 *   ou o Administrador — só leitura, selecionável em Usuários;
 * - `sincronizado`: clone de um global que ainda segue o original;
 * - `empresa`: perfil da empresa (criado nela ou clone já destacado).
 */
export type CompanyRoleOrigin = "dono" | "sincronizado" | "empresa"

/** Perfil na tela da empresa: o `IRole` com a origem e o que quem vê pode fazer com ele. */
export interface CompanyRoleDto extends IRole {
    origem: CompanyRoleOrigin
    /** Não pode ser editado/excluído/arrastado por quem vê (perfil do dono, acima do alcance ou sem `company.roles.edit`). */
    somenteLeitura: boolean
    /** Id do global de origem (clone), quando houver. */
    origemRoleId: string | null
    /** Nome do global de origem, quando ele ainda existe. */
    origemNome?: string | null
}

export interface CompanyRolesListDto {
    roles: CompanyRoleDto[]
    total: number
}
