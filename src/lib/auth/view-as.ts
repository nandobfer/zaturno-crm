import { Types } from "mongoose"
import {
    readViewAs,
    resolveViewAs,
    VIEW_AS_COOKIE,
    VIEW_AS_HEADER,
    VIEW_AS_TAB_COOKIE,
    type ViewAs,
    type ViewAsChoiceCheck,
    type ViewAsRejection,
    type ViewAsTarget,
} from "@nandobfer/perfix"
import { dbConnect } from "@/lib/db"
import { Branch } from "@/lib/db/models/Branch"
import { User } from "@/lib/db/models/User"
import { logger } from "@/lib/logger"
import { getAccessControl, getGlobalRolesByIds } from "./access"
import { parseCrmAssignment } from "./assignment"
import { applyViewAs, type AuthContext } from "./context"
import { expandRegionalLinks } from "./regional-links"
import { withCompanyRoles, type CompanyLinkWithRoles } from "./company-roles"

/**
 * "Visualizar como" no servidor: lê a simulação da requisição (cabeçalho `x-perfix-view-as` ou,
 * para Server Components, o cookie da aba em foco), REVALIDA tudo (administrador real, alvo
 * ativo, cargo ativo, filial ativa) e devolve o contexto efetivo (`applyViewAs`).
 */

export type ViewAsOutcome =
    | { status: "none" }
    | { status: "ok" }
    | { status: "forbidden" }
    | { status: "invalid"; motivo: ViewAsRejection }

export interface ViewAsRequestInput {
    header: string | null
    tabMapCookie: string | null
    tabCookie: string | null
}

export const VIEW_AS_REJECTION_MESSAGES: Record<ViewAsRejection, string> = {
    ALVO: "O usuário simulado não está mais ativo. A simulação foi encerrada.",
    CARGO: "O perfil simulado foi inativado ou excluído. A simulação foi encerrada.",
    ESCOLHA: "A filial simulada não está mais ativa. A simulação foi encerrada.",
}

export const VIEW_AS_FORBIDDEN_MESSAGE = "Apenas administradores podem visualizar como outro perfil ou usuário."

const TARGET_TTL_MS = 30_000
const targetCache = new Map<string, { at: number; target: ViewAsTarget<CompanyLinkWithRoles[]> | null }>()

/** Alvo pelo id do PERFIL (Mongo): ativo; cargos e vínculos vêm da atribuição (`users.atribuicao`). */
export async function loadViewAsTarget(userId: string): Promise<ViewAsTarget<CompanyLinkWithRoles[]> | null> {
    if (!Types.ObjectId.isValid(userId)) return null
    const cached = targetCache.get(userId)
    if (cached && Date.now() - cached.at < TARGET_TTL_MS) return cached.target
    await dbConnect()
    const profile = await User.findById(userId).select("authId nome ativo").lean()
    let target: ViewAsTarget<CompanyLinkWithRoles[]> | null = null
    if (profile) {
        const ativo = profile.ativo !== false
        if (ativo) {
            const assignment = parseCrmAssignment(await getAccessControl().assignments.get(profile.authId))
            const { roles } = await getAccessControl().load(profile.authId, assignment)
            const links = await withCompanyRoles(await expandRegionalLinks(assignment.extra?.empresas ?? []))
            target = { id: String(profile._id), nome: profile.nome, ativo: true, roles, extra: links }
        } else {
            target = { id: String(profile._id), nome: profile.nome, ativo: false, roles: [] }
        }
    }
    targetCache.set(userId, { at: Date.now(), target })
    return target
}

async function loadActiveRole(roleId: string) {
    // Simula-se só perfil global (perfil da empresa não entra no seletor, ZC-26).
    const [role] = await getGlobalRolesByIds([roleId])
    return role && role.ativo !== false ? role : null
}

async function loadBranch(id: string) {
    if (!Types.ObjectId.isValid(id)) return null
    await dbConnect()
    const branch = await Branch.findOne({ _id: id, ativa: true }).select("nome companyId").lean()
    return branch ? { id: String(branch._id), nome: branch.nome, companyId: String(branch.companyId) } : null
}

/** Monta o contexto efetivo (ou devolve o real com o motivo da recusa). */
export async function resolveRequestViewAs(
    real: AuthContext,
    input: ViewAsRequestInput,
): Promise<{ ctx: AuthContext; outcome: ViewAsOutcome }> {
    const read = readViewAs(input)
    if (read.invalid) logger.warn({ userId: real.userId, source: input.header ? "header" : "cookie" }, "[view-as] Simulação em formato inválido ignorada")
    return applyResolution(real, read.viewAs)
}

export async function applyResolution(real: AuthContext, viewAs: ViewAs | null): Promise<{ ctx: AuthContext; outcome: ViewAsOutcome }> {
    if (!viewAs) return { ctx: real, outcome: { status: "none" } }

    const chosen: { filial: Awaited<ReturnType<typeof loadBranch>> } = { filial: null }
    const result = await resolveViewAs<CompanyLinkWithRoles[]>({
        real: { userId: real.userId, nome: real.user.nome ?? "", effective: real.effective },
        viewAs,
        loadRole: loadActiveRole,
        loadTarget: loadViewAsTarget,
        choiceScopes: ["filial"],
        async checkChoice(_scope, value): Promise<ViewAsChoiceCheck> {
            if (!value) return "pending"
            chosen.filial = await loadBranch(value)
            return chosen.filial ? "ok" : "invalid"
        },
    })

    if (result.status === "none") return { ctx: real, outcome: { status: "none" } }
    if (result.status === "forbidden" || result.status === "invalid") {
        logger.warn({ userId: real.userId, viewAs, status: result.status, motivo: result.status === "invalid" ? result.motivo : undefined }, "[view-as] Simulação recusada")
        return { ctx: real, outcome: result }
    }

    const ctx = applyViewAs(real, {
        tipo: result.subject.tipo,
        marker: result.marker,
        subjectId: result.subject.id,
        alvoNome: result.subject.nome,
        roles: result.subject.roles,
        effective: result.effective,
        links: result.subject.extra,
        filial: chosen.filial,
    })
    return { ctx, outcome: { status: "ok" } }
}

/** Lê cabeçalho e cookies da requisição atual (fora de requisição: sem simulação). */
export async function readViewAsRequest(): Promise<ViewAsRequestInput> {
    try {
        const { cookies, headers } = await import("next/headers")
        const [headerStore, cookieStore] = await Promise.all([headers(), cookies()])
        return {
            header: headerStore.get(VIEW_AS_HEADER),
            tabMapCookie: cookieStore.get(VIEW_AS_COOKIE)?.value ?? null,
            tabCookie: cookieStore.get(VIEW_AS_TAB_COOKIE)?.value ?? null,
        }
    } catch {
        return { header: null, tabMapCookie: null, tabCookie: null }
    }
}
