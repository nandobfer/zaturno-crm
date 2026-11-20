import { dbConnect } from "@/lib/db"
import { User } from "@/lib/db/models/User"
import { companyLinksOf } from "@/lib/auth/assignment"
import { expandRegionalLinks } from "@/lib/auth/regional-links"
import { listAssignments } from "./account-admin"

/**
 * Usuários ATIVOS vinculados a uma empresa (vínculos em `users.atribuicao` + perfil no Mongo). Usado para
 * validar vendedor/responsável e alimentar seletores de responsável e rodízio.
 * Cache curto por instância (as atribuições já têm cache na biblioteca).
 */

export interface CompanyMember {
    id: string
    nome: string
    email: string
    /** Filiais do vínculo nesta empresa (diretas + das regionais vinculadas). */
    filiais: string[]
}

const TTL_MS = 30_000
let cache: { at: number; byCompany: Map<string, CompanyMember[]> } | null = null

async function load(): Promise<Map<string, CompanyMember[]>> {
    if (cache && Date.now() - cache.at < TTL_MS) return cache.byCompany
    await dbConnect()
    const [profiles, assignments] = await Promise.all([
        User.find({ ativo: true }).select("_id authId nome email").lean(),
        listAssignments(),
    ])
    const byCompany = new Map<string, CompanyMember[]>()
    const rows = profiles.flatMap((profile) => companyLinksOf(assignments.get(profile.authId)).map((link) => ({ profile, link })))
    // Uma expansão só para todos os vínculos: filiais das regionais entram como filiais.
    const links = await expandRegionalLinks(rows.map((row) => row.link))
    rows.forEach(({ profile }, index) => {
        const link = links[index]!
        const list = byCompany.get(link.companyId) ?? []
        list.push({ id: String(profile._id), nome: profile.nome, email: profile.email, filiais: link.filiais })
        byCompany.set(link.companyId, list)
    })
    for (const list of byCompany.values()) list.sort((a, b) => a.nome.localeCompare(b.nome, "pt-BR"))
    cache = { at: Date.now(), byCompany }
    return byCompany
}

export async function listCompanyMembers(companyId: string): Promise<CompanyMember[]> {
    return (await load()).get(companyId) ?? []
}

export async function isCompanyMember(companyId: string, userId: string): Promise<boolean> {
    return (await listCompanyMembers(companyId)).some((member) => member.id === userId)
}

/** Nomes por id (para exibição); ids desconhecidos ficam fora do mapa. */
export async function memberNames(companyId: string): Promise<Map<string, string>> {
    return new Map((await listCompanyMembers(companyId)).map((member) => [member.id, member.nome]))
}

export function forgetCompanyMembersCache() {
    cache = null
}
