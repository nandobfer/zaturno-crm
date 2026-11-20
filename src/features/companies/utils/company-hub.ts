import { differenceInCalendarDays, format } from "date-fns"
import { ptBR } from "date-fns/locale"
import { normalizeSearch } from "@/features/clients/utils/search"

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
