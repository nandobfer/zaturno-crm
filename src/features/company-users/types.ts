import type { AssignableRoleDto } from "@/features/users/services/user-admin-service"
import type { BranchDto, RegionDto } from "@/features/companies/types"
import type { InviteAvailabilityDto, InviteResultDto } from "@/features/auth/services/account-invites"

export interface RoleChipDto {
    id: string
    nome: string
    cor: string
}

/** Usuário vinculado à empresa, como a tela Usuários da empresa mostra (ZC-17). */
export interface CompanyUserDto {
    id: string
    nome: string
    email: string
    ativo: boolean
    fotoUrl: string
    ultimoAcesso: string | null
    /** Perfis NESTA empresa (vazio = usa os perfis globais). */
    cargos: RoleChipDto[]
    /** Perfis globais (valem aqui quando `cargos` está vazio). */
    cargosGlobais: RoleChipDto[]
    filiais: string[]
    regionais: string[]
    /** Os perfis globais dão acesso a todas as empresas: remover o vínculo não tira o acesso a esta. */
    acessoTodasEmpresas: boolean
    /** Quem lista pode administrar este usuário (hierarquia). */
    gerenciavel: boolean
    /** Conta sem senha e sem Google (ZC-82): aguarda a senha do convite ("Reenviar convite"). */
    aguardandoSenha: boolean
}

/** Cadastro recém-feito: o usuário e, no acesso por convite, se o e-mail saiu (ZC-82). */
export type CreatedCompanyUserDto = CompanyUserDto & { convite: InviteResultDto | null }

/** Resultado da busca por e-mail: só o mínimo, nunca a ficha de outra empresa. */
export interface CompanyUserLookupDto {
    existe: boolean
    nome: string | null
    jaVinculado: boolean
    gerenciavel: boolean
    /** Id do usuário quando já vinculado (para "Editar vínculo"). */
    id: string | null
}

export interface CompanyUserOptionsDto {
    roles: AssignableRoleDto[]
    branches: BranchDto[]
    regions: RegionDto[]
    /** O convite por e-mail pode sair agora (ZC-82)? Senão, o motivo para a tela. */
    convite: InviteAvailabilityDto
}

export interface CompanyUserUnlinkResult {
    id: string
    /** Continua acessando a empresa pelos perfis globais (sem restrição de empresa). */
    continuaComAcesso: boolean
}

export type CompanyUserLinkResult = { status: "linked" | "already-linked"; user: CompanyUserDto }
