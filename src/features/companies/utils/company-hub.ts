import { differenceInCalendarDays, format } from "date-fns"
import { ptBR } from "date-fns/locale"
import { normalizeSearch } from "@/features/clients/utils/search"
import type { MeCompany } from "@/features/users/types"
import type { CompanyPlanBadgeDto } from "@/features/company-plan/types"
import type { CompanyDto, CompanyListItemDto } from "../types"

/** Quantas empresas aparecem em "Acessados recentemente". */
export const RECENT_COMPANIES_LIMIT = 3

interface Accessed {
    nome: string
    ultimoAcesso: string | null
}

/** Sem acento, maiúsculas, espaços nem hífens: "orbita-pneus" e "Órbita Pneus" são a mesma busca. */
const compact = (text: string) => normalizeSearch(text).replace(/[\s-]+/g, "")

/** Busca por trecho do nome ("concessionarias" → "Concessionárias"). */
export function searchCompanies<T extends Pick<Accessed, "nome">>(companies: readonly T[], term: string): T[] {
    const query = compact(term)
    if (!query) return [...companies]
    return companies.filter((company) => compact(company.nome).includes(query))
}

/**
 * Alcance da pessoa num CRM, no cartão do hub (#190): carteira vence; por filial, conforme as filiais ativas do
 * vínculo ("Filial Londrina", "3 de 5 filiais", "Todas as filiais", "Nenhuma filial"); sem restrição, todas.
 */
export function companyReach(restricted: readonly string[], linked: readonly string[], branches: readonly { id: string; nome: string }[]): string {
    if (restricted.includes("carteira")) return "Minha carteira"
    if (!restricted.includes("filial")) return "Todas as filiais"
    const mine = branches.filter((branch) => linked.includes(branch.id))
    if (mine.length === 0) return "Nenhuma filial"
    if (mine.length === branches.length) return "Todas as filiais"
    if (mine.length === 1) return `Filial ${mine[0]!.nome}`
    return `${mine.length} de ${branches.length} filiais`
}

/** Dados do cadastro no cartão do hub, só para quem tem `companies.view` (#12). */
export interface HubAdminDetails {
    slug: string
    filiaisCount: number
    usuariosCount: number
    ativa: boolean
}

/** Um cartão do hub: identidade, o que a pessoa tem no CRM (se acessa) e, para o administrador, o cadastro. */
export interface HubEntry {
    id: string
    slug: string
    nome: string
    descricao: string
    icone: MeCompany["icone"]
    logoUrl: string | null
    corPrimaria: string
    capa: MeCompany["capa"]
    ativa: boolean
    /** Alcance da pessoa no CRM; `null` quando ela não acessa o CRM. */
    alcance: string | null
    filiais: string[]
    ultimoAcesso: string | null
    /** Destino de "Entrar" (`/{slug}`); `null` quando não há CRM para abrir (inativa ou sem acesso). */
    href: string | null
    /** Por que não dá para entrar ("Empresa inativa", "Sem acesso"). */
    blockedReason: string | null
    admin: HubAdminDetails | null
    /** Selo do plano em vigor (ZC-12); `null` = sem selo (sem permissão ou sem planos). */
    plano: CompanyPlanBadgeDto | null
}

export type HubMode = "home" | "admin"

const adminDetails = (company: CompanyDto): HubAdminDetails => ({
    slug: company.slug,
    filiaisCount: company.filiaisCount,
    usuariosCount: company.usuariosCount,
    ativa: company.ativa,
})

/**
 * Cartões do hub (#12). No início (`home`), os CRMs acessíveis, com os dados do cadastro quando ele veio (quem tem
 * `companies.view`). Na administração (`admin`), todas as empresas do cadastro, inclusive inativas e sem vínculo:
 * as que a pessoa acessa ganham o alcance e o "Entrar"; as demais ficam sem destino, com o motivo.
 */
export function buildHubEntries(mode: HubMode, accessible: readonly MeCompany[], registry: readonly CompanyListItemDto[] | null): HubEntry[] {
    const byId = new Map((registry ?? []).map((company) => [company.id, company]))
    if (mode === "home") {
        return accessible.map((company) => {
            const record = byId.get(company.id)
            return {
                ...company,
                ativa: record?.ativa ?? true,
                href: `/${company.slug}`,
                blockedReason: null,
                admin: record ? adminDetails(record) : null,
                plano: company.plano ?? record?.plano ?? null,
            }
        })
    }
    const mine = new Map(accessible.map((company) => [company.id, company]))
    return (registry ?? []).map((company) => {
        const own = mine.get(company.id)
        return {
            id: company.id,
            slug: company.slug,
            nome: company.nome,
            descricao: company.descricao,
            icone: company.icone,
            logoUrl: company.logoUrl,
            corPrimaria: company.corPrimaria,
            capa: company.capa,
            ativa: company.ativa,
            alcance: own?.alcance ?? null,
            filiais: own?.filiais ?? [],
            ultimoAcesso: own?.ultimoAcesso ?? null,
            href: own ? `/${company.slug}` : null,
            blockedReason: own ? null : company.ativa ? "Sem acesso" : "Empresa inativa",
            admin: adminDetails(company),
            plano: company.plano ?? null,
        }
    })
}

/** Mais recente primeiro; as nunca acessadas vão para o fim, em ordem alfabética. */
export function sortByRecentAccess<T extends Accessed>(companies: readonly T[]): T[] {
    return [...companies].sort((a, b) => {
        if (a.ultimoAcesso && b.ultimoAcesso) return b.ultimoAcesso.localeCompare(a.ultimoAcesso)
        if (a.ultimoAcesso) return -1
        if (b.ultimoAcesso) return 1
        return a.nome.localeCompare(b.nome, "pt-BR")
    })
}

/** Empresas já acessadas, da mais recente para a mais antiga, até `limit`. */
export function recentCompanies<T extends Accessed>(companies: readonly T[], limit = RECENT_COMPANIES_LIMIT): T[] {
    return sortByRecentAccess(companies.filter((company) => company.ultimoAcesso)).slice(0, limit)
}

/** "hoje, 10:05", "ontem, 17:40", "28 set" ou "28 set 2025" (outro ano). */
export function formatAccessTime(iso: string, now: Date = new Date()): string {
    const date = new Date(iso)
    const days = differenceInCalendarDays(now, date)
    if (days === 0) return `hoje, ${format(date, "HH:mm")}`
    if (days === 1) return `ontem, ${format(date, "HH:mm")}`
    const pattern = date.getFullYear() === now.getFullYear() ? "d MMM" : "d MMM yyyy"
    return format(date, pattern, { locale: ptBR }).replace(".", "")
}

/** Data e hora completas para dica e leitor de tela ("6 de outubro de 2026 às 10:05"). */
export function formatAccessFull(iso: string): string {
    return format(new Date(iso), "d 'de' MMMM 'de' yyyy 'às' HH:mm", { locale: ptBR })
}
