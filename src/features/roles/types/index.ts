import type { ColorToken } from "@/lib/constants/color-palette"
import type { ScopeName } from "@/lib/permissions/scopes"

/**
 * Perfil (cargo) como o cliente o vê — o documento do model `Role` já serializado.
 * `_id` é `string`: estes objetos sempre chegam por JSON de `/api/roles`.
 */
export interface IRole {
    _id: string
    /** Derivado do nome na criação e imutável depois. */
    slug: string
    nome: string
    descricao?: string
    cor: ColorToken
    /** Chaves de folha já expandidas. O perfil Administrador guarda `["*"]`. */
    permissoes: string[]
    /** Escopos de dados que o perfil restringe (`filial`, `carteira`). */
    escopos: ScopeName[]
    /**
     * Índice na hierarquia — 0 é o topo. Não é campo do documento: a lista do singleton
     * `role_hierarchy` guarda a ordem e `comPosicao` a injeta na resposta.
     */
    posicao?: number
    ativo: boolean

    // Campos de auditoria (auditPlugin)
    createdBy?: string
    createdAt?: string
    updatedBy?: string
    updatedAt?: string
    /** Nomes de quem criou/atualizou, resolvidos no detalhe (`GET /api/roles/[id]`). */
    createdByNome?: string | null
    updatedByNome?: string | null

    /** Quantos usuários têm o perfil na atribuição (`users.atribuicao`). */
    usuariosCount?: number
}

export interface GetRolesResponse {
    roles: IRole[]
    total: number
    page: number
    totalPages: number
}

export interface GetRolesParams {
    ativo?: boolean
    search?: string
    page?: number
    limit?: number
}

/** Membro de um perfil, no formato reduzido que a aba Membros precisa. */
export interface RoleMemberOption {
    _id: string
    nome: string
    email: string
    ativo: boolean
    /** Vínculos empresa/filial; para o alerta importa se falta filial em alguma empresa. */
    empresas: { companyId: string; filiais: string[] }[]
}
