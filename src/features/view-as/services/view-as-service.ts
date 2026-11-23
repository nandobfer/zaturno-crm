import { resolveUserRoles, WILDCARD } from "@nandobfer/perfix"
import { recordAudit } from "@/lib/audit/record"
import { getRolesByIds } from "@/lib/auth/access"
import type { AuthContext } from "@/lib/auth/context"
import { DomainError } from "@/lib/auth/company-route"
import { findActiveCompanyBySlug } from "@/lib/auth/server"
import { applyResolution } from "@/lib/auth/view-as"
import { dbConnect } from "@/lib/db"
import { Branch } from "@/lib/db/models/Branch"
import { Role } from "@/lib/db/models/Role"
import { User } from "@/lib/db/models/User"
import { loggerFor } from "@/lib/logger"
import { accentInsensitivePattern } from "@/lib/text/search"
import { listAssignments } from "@/features/users/services/account-admin"
import type { CrmAssignment } from "@/lib/auth/assignment"
import type { ViewAsBranchOption, ViewAsEventInput, ViewAsRoleOption, ViewAsUserOption, ViewAsUsersQuery } from "../schemas"

/**
 * Dados do seletor "Visualizar como". Todas as funções recebem o contexto REAL (só o
 * administrador de verdade chega aqui) — nunca o simulado.
 */

/** Perfis ATIVOS na ordem da hierarquia. */
export async function listViewAsRoles(): Promise<ViewAsRoleOption[]> {
    await dbConnect()
    const rows = await Role.find({ ativo: true, companyId: null }).select("_id").lean()
    const roles = resolveUserRoles(await getRolesByIds(rows.map((row) => String(row._id))))
    return roles
        .filter((role) => role.ativo !== false)
        .map((role) => ({
            id: role.id,
            slug: role.slug,
            nome: role.nome,
            cor: role.cor ?? "cinza",
            posicao: role.posicao,
            escopos: [...(role.escopos ?? [])],
            coringa: role.permissoes.includes(WILDCARD),
        }))
}

/** Filiais ATIVAS da empresa do slug (empresa inexistente/inativa → 404 genérica). */
export async function listViewAsBranches(slug: string): Promise<ViewAsBranchOption[]> {
    const company = await findActiveCompanyBySlug(slug)
    if (!company) throw new DomainError(404, "Não encontrado")
    await dbConnect()
    const rows = await Branch.find({ companyId: company.id, ativa: true }).select("nome codigo").sort({ nome: 1 }).lean()
    return rows.map((row) => ({ id: String(row._id), nome: row.nome, codigo: row.codigo ?? "" }))
}

/**
 * Usuários ATIVOS de todas as empresas, por nome (primeiros `limit`), filtrados por nome ou
 * e-mail sem diferenciar acento nem maiúsculas. Desativados ficam de fora.
 */
export async function searchViewAsUsers(query: ViewAsUsersQuery): Promise<{ items: ViewAsUserOption[]; total: number }> {
    await dbConnect()
    const filter: Record<string, unknown> = {
        ativo: { $ne: false },
    }
    const pattern = accentInsensitivePattern(query.q)
    if (pattern) filter.$or = [{ nome: { $regex: pattern, $options: "i" } }, { email: { $regex: pattern, $options: "i" } }]

    const [rows, total] = await Promise.all([
        User.find(filter).select("nome email authId").collation({ locale: "pt", strength: 1 }).sort({ nome: 1 }).limit(query.limit).lean(),
        User.countDocuments(filter),
    ])
    const assignments = rows.length > 0 ? await listAssignments() : new Map<string, CrmAssignment>()
    const roleIds = [...new Set(rows.flatMap((row) => assignments.get(row.authId)?.roles ?? []))]
    const roles = new Map((await getRolesByIds(roleIds)).map((role) => [role.id, role]))

    return {
        total,
        items: rows.map((row) => ({
            id: String(row._id),
            nome: row.nome,
            email: row.email,
            cargos: resolveUserRoles(
                (assignments.get(row.authId)?.roles ?? [])
                    .map((id) => roles.get(id))
                    .filter((role): role is NonNullable<typeof role> => Boolean(role) && role?.ativo !== false),
            ).map((role) => ({ id: role.id, nome: role.nome, cor: role.cor ?? "cinza" })),
        })),
    }
}

const ACAO_POR_EVENTO = { inicio: "SIMULACAO_INICIO", troca: "SIMULACAO_TROCA", fim: "SIMULACAO_FIM" } as const

/**
 * Auditoria do início, da troca e do fim da simulação: quem simulou, tipo, alvo, filial,
 * empresa atual e data/hora. O alvo é relido no servidor (o nome não vem do cliente).
 */
export async function recordViewAsEvent(real: AuthContext, input: ViewAsEventInput): Promise<void> {
    const company = input.slug ? await findActiveCompanyBySlug(input.slug) : null
    const resolved = await applyResolution(real, input.viewAs)
    const info = resolved.ctx.viewAs
    const alvoId = input.viewAs.tipo === "usuario" ? input.viewAs.userId : input.viewAs.roleId
    const simulacao = {
        tipo: input.viewAs.tipo,
        alvoId,
        alvoNome: info?.alvoNome ?? null,
        filialId: info?.filial?.id ?? (input.viewAs.tipo === "cargo" ? (input.viewAs.escolhas?.filial ?? null) : null),
        filialNome: info?.filial?.nome ?? null,
    }
    await recordAudit({
        companyId: company?.id ?? null,
        userId: real.userId,
        authId: real.authId,
        entidade: "Simulacao",
        entidadeId: alvoId,
        acao: ACAO_POR_EVENTO[input.evento],
        depois: { ...simulacao, empresa: company ? { id: company.id, slug: company.slug } : null },
        // O próprio evento descreve a simulação; não duplica o marcador da requisição.
        simulacao: null,
    })
    loggerFor({ companyId: company?.id, userId: real.userId, simulacao }).info({ evento: input.evento }, "[view-as] Simulação registrada")
}
