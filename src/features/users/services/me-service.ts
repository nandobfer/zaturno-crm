import { restrictedScopes } from "@nandobfer/perfix"
import { buildCompanyContext, companyRolesOf, type AuthContext } from "@/lib/auth/context"
import { dbConnect } from "@/lib/db"
import { Company } from "@/lib/db/models/Company"
import { CompanyAccess } from "@/lib/db/models/CompanyAccess"
import { Branch } from "@/lib/db/models/Branch"
import { DEFAULT_COMPANY_ICON, type CompanyIcon } from "@/lib/companies/identity"
import { companyReach } from "@/features/companies/utils/company-hub"
import { logger } from "@/lib/logger"
import { getCompanyLogoUrl } from "@/lib/companies/logo"
import { scopes } from "@/lib/permissions/scopes"
import { loadPlansForBadges } from "@/features/company-plan/services/company-plan-service"
import { companyPlanBadge } from "@/features/company-plan/utils/badge"
import type { CurrentUser, MeCompany } from "../types"

/**
 * Filtro Mongo das empresas ATIVAS que o usuário acessa; `null` quando não acessa nenhuma (perfil
 * restrito por empresa e sem vínculo) — nem vale consultar.
 */
export function accessibleCompaniesFilter(auth: AuthContext): Record<string, unknown> | null {
    const vinculos = auth.companyLinks
    if (auth.companyAccess === "all") return { ativa: true }
    if (vinculos.length === 0) return null
    return { _id: { $in: vinculos.map((v) => v.companyId.toString()) }, ativa: true }
}

/**
 * Empresas ATIVAS que o usuário acessa, em ordem alfabética: as vinculadas ou, sem restrição do
 * escopo `empresa`, todas (filiais continuam vindo do vínculo, quando houver). Cada uma traz o
 * último acesso DESTE usuário (`company_accesses`), ou `null` se nunca acessou.
 */
export async function listUserCompanies(auth: AuthContext): Promise<MeCompany[]> {
    const filter = accessibleCompaniesFilter(auth)
    if (!filter) return []
    await dbConnect()
    const vinculos = auth.companyLinks
    const [companies, accesses, planos] = await Promise.all([
        Company.find(filter).sort({ nome: 1 }).lean(),
        CompanyAccess.find({ userId: auth.userId }).select("companyId ultimoAcesso").lean(),
        loadPlansForBadges(),
    ])
    const now = new Date()
    // Selo do plano (ZC-12): quem administra as empresas, ou quem vê o Meu plano NESTA empresa (perfil por empresa).
    const seesPlan = (company: (typeof companies)[number]) =>
        auth.can("companies.view") ||
        Boolean(
            buildCompanyContext(auth, {
                id: String(company._id),
                slug: company.slug,
                nome: company.nome,
                cores: { primaria: company.cores?.primaria ?? "#0B57C4" },
                logoKey: company.logo?.key ?? null,
                criadaPor: company.criadaPor ?? null,
            })?.auth.can("company_plan.view"),
        )
    const lastAccess = new Map(accesses.map((access) => [String(access.companyId), access.ultimoAcesso]))
    // Filiais ativas de cada empresa: o alcance compara com as do vínculo ("3 de 5 filiais").
    const branchRows = await Branch.find({ companyId: { $in: companies.map((company) => company._id) }, ativa: true }).select("companyId nome").lean()
    const branchesOf = (companyId: string) => branchRows.filter((row) => String(row.companyId) === companyId).map((row) => ({ id: String(row._id), nome: row.nome }))
    return Promise.all(
        companies.map(async (company) => {
            const vinculo = vinculos.find((v) => v.companyId.toString() === String(company._id))
            const filiais = (vinculo?.filiais ?? []).map((id) => id.toString())
            const capaUrl = await getCompanyLogoUrl(company.capa?.key)
            return {
                id: String(company._id),
                slug: company.slug,
                nome: company.nome,
                logoUrl: await getCompanyLogoUrl(company.logo?.key),
                corPrimaria: company.cores?.primaria ?? "#0B57C4",
                descricao: company.descricao ?? "",
                icone: (company.icone ?? DEFAULT_COMPANY_ICON) as CompanyIcon,
                capa: capaUrl && company.capa ? { url: capaUrl, focoX: company.capa.focoX ?? 50, focoY: company.capa.focoY ?? 50 } : null,
                // Perfis por empresa (ZC-17): o alcance usa os escopos dos perfis válidos NESTA empresa.
                alcance: companyReach(restrictedScopes(scopes, companyRolesOf(auth, vinculo)), filiais, branchesOf(String(company._id))),
                filiais,
                ultimoAcesso: lastAccess.get(String(company._id))?.toISOString() ?? null,
                plano: planos && seesPlan(company) ? companyPlanBadge((company as { plano?: unknown }).plano, planos, now) : null,
            }
        }),
    )
}

/**
 * Usuário logado. Com `companyAuth` (contexto da empresa de `?slug=`, ZC-17), perfis, permissões e escopos
 * são os válidos NESSA empresa; empresas, simulação e dados pessoais continuam os globais.
 */
export async function buildCurrentUser(globalAuth: AuthContext, companyAuth?: AuthContext): Promise<CurrentUser> {
    const auth = companyAuth ?? globalAuth
    // Dados pessoais são sempre de quem está logado, mesmo no "visualizar como".
    const user = auth.user
    return {
        _id: auth.userId,
        authId: auth.authId,
        nome: user.nome ?? "",
        email: user.email ?? "",
        fotoUrl: (await getCompanyLogoUrl(user.fotoKey)) ?? "",
        telefone: user.telefone ?? "",
        cargos: auth.roles.map((role) => ({
            _id: role.id,
            slug: role.slug,
            nome: role.nome,
            cor: role.cor ?? "cinza",
            posicao: role.posicao,
            ativo: role.ativo !== false,
            escopos: [...(role.escopos ?? [])],
            permissoes: [...role.permissoes],
        })),
        permissoes: [...auth.effective],
        escoposRestritos: restrictedScopes(scopes, auth.roles),
        empresas: await listUserCompanies(globalAuth),
        ultimaEmpresaId: user.ultimaEmpresaId ?? null,
        realIsAdministrator: (globalAuth.real ?? globalAuth).isAdministrator,
        simulacao: auth.viewAs
            ? {
                  tipo: auth.viewAs.tipo,
                  alvoId: auth.viewAs.marker.alvoId,
                  alvoNome: auth.viewAs.alvoNome,
                  filial: auth.viewAs.filial,
                  restringeFilial: auth.viewAs.restringeFilial,
              }
            : null,
    }
}

/**
 * Registra a entrada na empresa: data e hora em `company_accesses` (recentes, cartões e seletor) e, no
 * perfil, a última empresa e o último acesso (edição de usuário) — em TODA entrada, não só ao trocar de
 * empresa (#319). Preferência de navegação: nunca lança nem impede o acesso. Durante "visualizar como"
 * não registra nada (a navegação é do simulador, não do alvo).
 */
export async function touchLastCompany(auth: AuthContext, companyId: string): Promise<void> {
    if (auth.viewAs) return
    const now = new Date()
    try {
        await dbConnect()
        await CompanyAccess.updateOne({ userId: auth.userId, companyId }, { $set: { ultimoAcesso: now } }, { upsert: true })
        const { User } = await import("@/lib/db/models/User")
        await User.updateOne({ _id: auth.userId }, { $set: { ultimaEmpresaId: companyId, ultimoAcesso: now } })
    } catch (error) {
        logger.warn({ err: error, companyId, userId: auth.userId }, "[users] Falha ao registrar o acesso à empresa")
    }
}
