import type { CompanyPlanBadgeDto } from "@/features/company-plan/types"
import type { CompanyIcon } from "@/lib/companies/identity"
import type { CompanyCoverDto } from "@/features/companies/types"

/** Tipos do usuário no navegador (`GET /api/users/me`). */

export interface MeRole {
    _id: string
    slug: string
    nome: string
    cor: string
    posicao: number
    ativo: boolean
    escopos: string[]
    permissoes: string[]
}

export interface MeCompany {
    id: string
    slug: string
    nome: string
    logoUrl: string | null
    corPrimaria: string
    /** Identidade do CRM (#189): descrição, ícone (sem logo) e capa do cartão do hub. */
    descricao: string
    icone: CompanyIcon
    capa: CompanyCoverDto | null
    /** Alcance da pessoa no CRM, para o cartão do hub ("Minha carteira", "3 de 5 filiais"…). */
    alcance: string
    filiais: string[]
    /** Último acesso deste usuário à empresa (ISO), ou `null` se nunca acessou. */
    ultimoAcesso: string | null
    /** Selo do plano em vigor no cartão do hub (ZC-12): só com `companies.view` ou `company_plan.view` na empresa. */
    plano: CompanyPlanBadgeDto | null
}

export interface CurrentUser {
    _id: string
    authId: string
    nome: string
    email: string
    /** URL assinada da foto do perfil; vazia = iniciais. */
    fotoUrl: string
    /** Celular (E.164 só com dígitos), editado no "Meu perfil". */
    telefone: string
    cargos: MeRole[]
    /** Permissões efetivas (união dos cargos ativos; pode conter `*`). */
    permissoes: string[]
    /** Escopos restritos pelos cargos ativos. */
    escoposRestritos: string[]
    empresas: MeCompany[]
    ultimaEmpresaId: string | null
    /** Quem está logado tem o coringa de verdade (pode usar "Visualizar como"). */
    realIsAdministrator: boolean
    /** Simulação ativa ("visualizar como"): cargos, permissões, escopos e empresas acima são os simulados. */
    simulacao: MeSimulation | null
}

export interface MeSimulation {
    tipo: "cargo" | "usuario"
    /** Id do cargo ou do usuário simulado. */
    alvoId: string
    alvoNome: string
    /** Filial escolhida ao simular cargo restrito por filial (pode ser de outra empresa). */
    filial: { id: string; nome: string; companyId: string } | null
    /** O cargo simulado restringe filial: cada empresa exige escolher uma filial dela. */
    restringeFilial: boolean
}
