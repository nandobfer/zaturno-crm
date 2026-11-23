import { Types } from "mongoose"
import { dbConnect } from "@/lib/db"
import { Company } from "@/lib/db/models/Company"
import { Role } from "@/lib/db/models/Role"
import { User } from "@/lib/db/models/User"
import { recordAudit } from "@/lib/audit/record"
import { DomainError } from "@/lib/auth/company-route"
import { buildCrmAssignment, companyLinksOf } from "@/lib/auth/assignment"
import { loggerFor } from "@/lib/logger"
import { listAssignments, setAssignment } from "@/features/users/services/account-admin"
import { forgetCompanyMembersCache } from "@/features/users/services/company-members"
import {
    ceilingOf,
    cloneContentOf,
    COMPANY_ROLES_SYSTEM_USER,
    contentSnapshot,
    isCloneCandidate,
    loadGlobalRoleRows,
    notifyCompanyRolesChanged,
    resolveOwnerRoleRow,
} from "./company-role-common"

/**
 * NASCIMENTO dos perfis da empresa (ZC-26, D2 + D3): cada perfil global ativo ou inativo posicionado ABAIXO do perfil
 * do dono vira um perfil da empresa (clone sincronizado), na posição do global. Depois, os vínculos desta empresa que
 * apontavam para um global clonado passam a apontar para o clone (P4: mesmas permissões).
 *
 * Idempotente: o marcador `companies.perfisIniciadosEm` é reservado de forma atômica (só uma chamada nasce os
 * perfis) e o índice único `{ companyId, origemRoleId }` impede clone duplicado. Se criar os clones falhar, os
 * criados são removidos e o marcador é desfeito — a próxima chamada (garantia da tela) tenta de novo.
 */

export interface CompanyRolesBootstrapResult {
    /** `false` quando os perfis da empresa já tinham nascido (nada foi feito). */
    iniciados: boolean
    criados: number
    /** Usuários cujo vínculo passou do global para o clone. */
    vinculosTrocados: number
    /** Vínculos que não puderam ser trocados (ficam no global, que continua valendo). */
    vinculosComFalha: number
}

interface Actor {
    userId: string
    authId?: string
}

const NOT_STARTED: CompanyRolesBootstrapResult = { iniciados: false, criados: 0, vinculosTrocados: 0, vinculosComFalha: 0 }

export const COMPANY_ROLES_BOOTSTRAP_ERROR = "Não foi possível preparar os perfis da empresa. Tente novamente."

export async function ensureCompanyRoles(companyId: string, actor?: Actor): Promise<CompanyRolesBootstrapResult> {
    if (!Types.ObjectId.isValid(companyId)) return NOT_STARTED
    await dbConnect()
    const company = (await Company.findOneAndUpdate(
        { _id: companyId, perfisIniciadosEm: null },
        { $set: { perfisIniciadosEm: new Date() } },
        { returnDocument: "before" },
    ).lean()) as { criadaPor?: string | null; perfisIgnorados?: Types.ObjectId[] } | null
    if (!company) return NOT_STARTED

    const log = loggerFor({ companyId, userId: actor?.userId })
    const audit = { userId: actor?.userId ?? COMPANY_ROLES_SYSTEM_USER, authId: actor?.authId }
    const companyObjectId = new Types.ObjectId(companyId)

    let created: Array<{ _id: Types.ObjectId; origemRoleId: Types.ObjectId; snapshot: ReturnType<typeof contentSnapshot> }> = []
    try {
        const globals = await loadGlobalRoleRows()
        const owner = await resolveOwnerRoleRow(company, globals)
        const teto = ceilingOf(owner)
        const ignorados = new Set((company.perfisIgnorados ?? []).map(String))
        const candidates = globals.filter((row) => isCloneCandidate(row, teto, ignorados)).sort((a, b) => a.posicao - b.posicao)
        if (candidates.length > 0) {
            const docs = await Role.insertMany(
                candidates.map((global) => ({
                    ...cloneContentOf(global),
                    companyId: companyObjectId,
                    slug: global.slug,
                    origemRoleId: global._id,
                    sincronizado: true,
                    posicaoHierarquia: global.posicao,
                })),
            )
            created = docs.map((doc) => ({
                _id: doc._id as Types.ObjectId,
                origemRoleId: doc.origemRoleId as Types.ObjectId,
                snapshot: contentSnapshot(doc as never),
            }))
        }
    } catch (error) {
        await Role.deleteMany({ companyId: companyObjectId, origemRoleId: { $ne: null } }).catch(() => undefined)
        await Company.updateOne({ _id: companyId }, { $set: { perfisIniciadosEm: null } }).catch(() => undefined)
        log.error({ err: error }, "[company-roles] Falha no nascimento dos perfis da empresa")
        throw new DomainError(503, COMPANY_ROLES_BOOTSTRAP_ERROR, "COMPANY_ROLES_BOOTSTRAP_FAILED")
    }

    for (const clone of created) {
        await recordAudit({
            companyId,
            ...audit,
            entidade: "Perfil",
            entidadeId: String(clone._id),
            acao: "CRIAR",
            depois: { origem: "nascimento", origemRoleId: String(clone.origemRoleId), sincronizado: true, ...clone.snapshot },
        })
    }

    const { trocados, falhas } = await remapCompanyLinks(companyId, new Map(created.map((clone) => [String(clone.origemRoleId), String(clone._id)])), audit)
    if (falhas > 0) log.error({ falhas }, "[company-roles] Vínculos que continuam no perfil global depois do nascimento")
    log.info({ criados: created.length, vinculosTrocados: trocados }, "[company-roles] Perfis da empresa criados")
    await notifyCompanyRolesChanged(companyId, null)
    return { iniciados: true, criados: created.length, vinculosTrocados: trocados, vinculosComFalha: falhas }
}

/**
 * P4: troca, nos vínculos DESTA empresa, o id do global clonado pelo id do clone. Cada usuário é gravado e
 * auditado à parte; falha num usuário não desfaz os outros (o vínculo antigo continua valendo pelo global).
 */
async function remapCompanyLinks(companyId: string, cloneByOrigin: ReadonlyMap<string, string>, audit: Actor): Promise<{ trocados: number; falhas: number }> {
    if (cloneByOrigin.size === 0) return { trocados: 0, falhas: 0 }
    const assignments = await listAssignments()
    const toChange = [...assignments].filter(([, assignment]) =>
        companyLinksOf(assignment).some((link) => link.companyId === companyId && (link.cargos ?? []).some((id) => cloneByOrigin.has(id))),
    )
    if (toChange.length === 0) return { trocados: 0, falhas: 0 }
    const profiles = (await User.find({ authId: { $in: toChange.map(([authId]) => authId) } }).select("_id authId").lean()) as unknown as Array<{ _id: Types.ObjectId; authId: string }>
    const userIdOf = new Map(profiles.map((profile) => [profile.authId, String(profile._id)]))

    let trocados = 0
    let falhas = 0
    for (const [authId, assignment] of toChange) {
        const links = companyLinksOf(assignment)
        const antes = links.find((link) => link.companyId === companyId)?.cargos ?? []
        const depois = [...new Set(antes.map((id) => cloneByOrigin.get(id) ?? id))]
        try {
            await setAssignment(authId, buildCrmAssignment(assignment.roles, links.map((link) => (link.companyId === companyId ? { ...link, cargos: depois } : link))))
            trocados += 1
            await recordAudit({
                companyId,
                userId: audit.userId,
                authId: audit.authId,
                entidade: "Usuario",
                entidadeId: userIdOf.get(authId) ?? authId,
                acao: "ATUALIZAR",
                antes: { empresa: companyId, perfis: antes },
                depois: { empresa: companyId, perfis: depois, origem: "perfis-da-empresa" },
            })
        } catch (err) {
            falhas += 1
            loggerFor({ companyId }).error({ err, authId }, "[company-roles] Falha ao trocar o perfil global pelo da empresa no vínculo")
        }
    }
    if (trocados > 0) forgetCompanyMembersCache()
    return { trocados, falhas }
}

/**
 * Chamado logo depois de criar a empresa (autocadastro, primeiro login com Google e Administração): o nascimento
 * não bloqueia a criação. Se falhar, fica no log e a tela de perfis (garantia) refaz — e, se a garantia também falhar,
 * a tela mostra o erro em vez de uma lista vazia.
 */
export async function bootstrapCompanyRolesAfterCreate(companyId: string, actor?: Actor): Promise<void> {
    try {
        await ensureCompanyRoles(companyId, actor)
    } catch (err) {
        loggerFor({ companyId, userId: actor?.userId }).error({ err }, "[company-roles] Nascimento dos perfis adiado para a abertura da tela")
    }
}
