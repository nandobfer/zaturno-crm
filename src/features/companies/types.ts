import type { CompanyIcon, CompanyMenu } from "@/lib/companies/identity"

/** DTOs de empresa e filial trafegados pela API. */

/** Capa do cartão do hub: URL assinada e o ponto do enquadramento (%). */
export interface CompanyCoverDto {
    url: string
    focoX: number
    focoY: number
}

export interface CompanyDto {
    id: string
    slug: string
    nome: string
    ativa: boolean
    corPrimaria: string
    corSecundaria: string | null
    entrada: boolean
    filialEntradaId: string | null
    logoUrl: string | null
    descricao: string
    icone: CompanyIcon
    menu: CompanyMenu
    capa: CompanyCoverDto | null
    filiaisCount: number
    usuariosCount: number
}

export interface BranchDto {
    id: string
    companyId: string
    codigo: string
    nome: string
    cidade: string
    uf: string
    regionalId: string | null
    /** Nome da regional (exibição). */
    regional: string | null
    endereco: string
    latitude: number | null
    longitude: number | null
    ativa: boolean
}

export interface RegionDto {
    id: string
    companyId: string
    codigo: string
    nome: string
    ativa: boolean
    filiaisCount: number
}
