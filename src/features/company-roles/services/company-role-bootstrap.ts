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
    companySlugs,
    contentSnapshot,
    freeCloneSlug,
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
 * Idempotente e seguro contra queda/concorrência:
 * - `companies.perfisIniciadosEm` só é gravado AO CONCLUIR (marca "pronto");
 * - o trabalho roda sob uma trava com prazo (`companies.perfisIniciandoEm`, lease de `BOOTSTRAP_LEASE_MS`), renovada
 *   entre as etapas: se o processo cair no meio (função da Vercel expirada), a trava vence e a próxima chamada refaz;
 * - quem perde a corrida espera a conclusão por alguns instantes e, se ela não vier, responde 503 (tentar de novo)
 *   — nunca segue como se os perfis estivessem prontos;
 * - os clones que já existirem (tentativa anterior interrompida) são reaproveitados, e o índice único
 *   `{ companyId, origemRoleId }` impede clone duplicado. Se criar os clones falhar, a trava é solta e a próxima
 *   chamada (garantia da tela) tenta de novo.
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
export const COMPANY_ROLES_BOOTSTRAP_BUSY = "Os perfis da empresa ainda estão sendo preparados. Tente novamente em instantes."

/** Prazo da trava do nascimento: vencido, outra chamada pode assumir (processo que caiu no meio). */
export const BOOTSTRAP_LEASE_MS = 60_000
/** Quanto quem perde a corrida espera a conclusão antes de responder 503. */
const WAIT_ATTEMPTS = 10
const WAIT_INTERVAL_MS = 300

type CompanyBootstrapRow = { criadaPor?: string | null; perfisIgnorados?: Types.ObjectId[]; perfisIniciadosEm?: Date | null }

const sleep = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms))

/** Pega a trava (livre ou vencida) de uma empresa cujos perfis ainda não nasceram. `null` = não pegou. */
async function acquireLease(companyId: string, stamp: Date): Promise<CompanyBootstrapRow | null> {
    return (await Company.findOneAndUpdate(
        {
            _id: companyId,
            perfisIniciadosEm: null,
            $or: [{ perfisIniciandoEm: null }, { perfisIniciandoEm: { $lt: new Date(stamp.getTime() - BOOTSTRAP_LEASE_MS) } }],
        },
        { $set: { perfisIniciandoEm: stamp } },
        { returnDocument: "after" },
    ).lean()) as CompanyBootstrapRow | null
}

/** Renova a trava entre as etapas (só se ainda for nossa). */
async function renewLease(companyId: string, stamp: Date): Promise<Date> {
    const next = new Date()
    await Company.updateOne({ _id: companyId, perfisIniciandoEm: stamp }, { $set: { perfisIniciandoEm: next } })
    return next
}

const isReady = async (companyId: string) =>
    Boolean(((await Company.findOne({ _id: companyId }).select("perfisIniciadosEm").lean()) as CompanyBootstrapRow | null)?.perfisIniciadosEm)

/** Outra chamada está nascendo os perfis: espera ela concluir; sem conclusão no prazo, 503 (tentar de novo). */
async function waitForOtherBootstrap(companyId: string): Promise<CompanyRolesBootstrapResult> {
    for (let attempt = 0; attempt < WAIT_ATTEMPTS; attempt += 1) {
        if (await isReady(companyId)) return NOT_STARTED
        await sleep(WAIT_INTERVAL_MS)
    }
    if (await isReady(companyId)) return NOT_STARTED
    throw new DomainError(503, COMPANY_ROLES_BOOTSTRAP_BUSY, "COMPANY_ROLES_BOOTSTRAP_IN_PROGRESS")
}

export async function ensureCompanyRoles(companyId: string, actor?: Actor): Promise<CompanyRolesBootstrapResult> {
    if (!Types.ObjectId.isValid(companyId)) return NOT_STARTED
    await dbConnect()
    const current = (await Company.findOne({ _id: companyId }).select("perfisIniciadosEm").lean()) as CompanyBootstrapRow | null
    if (!current || current.perfisIniciadosEm) return NOT_STARTED

    let stamp = new Date()
    const company = await acquireLease(companyId, stamp)
    if (!company) return waitForOtherBootstrap(companyId)

    const log = loggerFor({ companyId, userId: actor?.userId })
    const audit = { userId: actor?.userId ?? COMPANY_ROLES_SYSTEM_USER, authId: actor?.authId }
    const companyObjectId = new Types.ObjectId(companyId)

    let created: Array<{ _id: Types.ObjectId; origemRoleId: Types.ObjectId; snapshot: ReturnType<typeof contentSnapshot> }> = []
    const cloneByOrigin = new Map<string, string>()
    try {
        const globals = await loadGlobalRoleRows()
        const owner = await resolveOwnerRoleRow({ companyId, criadaPor: company.criadaPor ?? null }, globals)
        const teto = ceilingOf(owner)
        const ignorados = new Set((company.perfisIgnorados ?? []).map(String))
        // Tentativa anterior interrompida: os clones que já existem são reaproveitados, nunca duplicados.
        const existentes = (await Role.find({ companyId: companyObjectId, origemRoleId: { $ne: null } }).select("_id origemRoleId").lean()) as unknown as Array<{
            _id: Types.ObjectId
            origemRoleId: Types.ObjectId
        }>
        for (const row of existentes) cloneByOrigin.set(String(row.origemRoleId), String(row._id))
        const taken = await companySlugs(companyObjectId)
        const candidates = globals
            .filter((row) => isCloneCandidate(row, teto, ignorados) && !cloneByOrigin.has(String(row._id)))
            .sort((a, b) => a.posicao - b.posicao)
        if (candidates.length > 0) {
            const docs = await Role.insertMany(
                candidates.map((global) => {
                    const slug = freeCloneSlug(global.slug, taken)
                    taken.add(slug)
                    return {
                        ...cloneContentOf(global),
                        companyId: companyObjectId,
                        slug,
                        origemRoleId: global._id,
                        sincronizado: true,
                        posicaoHierarquia: global.posicao,
                    }
                }),
            )
            created = docs.map((doc) => ({
                _id: doc._id as Types.ObjectId,
                origemRoleId: doc.origemRoleId as Types.ObjectId,
                snapshot: contentSnapshot(doc as never),
            }))
            for (const clone of created) cloneByOrigin.set(String(clone.origemRoleId), String(clone._id))
        }
        stamp = await renewLease(companyId, stamp)
    } catch (error) {
        await Company.updateOne({ _id: companyId, perfisIniciandoEm: stamp }, { $set: { perfisIniciandoEm: null } }).catch(() => undefined)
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

    const { trocados, falhas } = await remapCompanyLinks(companyId, cloneByOrigin, audit)
    if (falhas > 0) log.error({ falhas }, "[company-roles] Vínculos que continuam no perfil global depois do nascimento")
    // Só agora os perfis estão prontos: grava o marcador e solta a trava.
    await Company.updateOne({ _id: companyId }, { $set: { perfisIniciadosEm: new Date(), perfisIniciandoEm: null } })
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
