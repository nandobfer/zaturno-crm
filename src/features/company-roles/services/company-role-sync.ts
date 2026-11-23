import { Types } from "mongoose"
import { dbConnect } from "@/lib/db"
import { Company } from "@/lib/db/models/Company"
import { Role } from "@/lib/db/models/Role"
import { recordAudit } from "@/lib/audit/record"
import { loggerFor } from "@/lib/logger"
import {
    ceilingOf,
    cloneContentOf,
    COMPANY_ROLES_SYSTEM_USER,
    companySlugs,
    contentSnapshot,
    freeCloneSlug,
    isCloneCandidate,
    isDuplicateKeyError,
    loadGlobalRoleRows,
    notifyCompanyRolesChanged,
    resolveOwnerRoleRow,
    type GlobalRoleRow,
} from "./company-role-common"

/**
 * SINCRONIZAÇÃO dos clones (ZC-26, D2): o SISTEMA copia o global para os clones que a empresa ainda não editou
 * (`sincronizado: true`). Nunca depende de quem está logado nem falha por permissão, e nunca vai do clone para o
 * global. Conteúdo sincronizado: nome, descrição, cor, permissões (sem Administração/Integrações), escopos (sempre
 * com `empresa`) e ativo. A posição NÃO acompanha o global depois do nascimento: a ordem da empresa é dela (P1).
 *
 * Cada empresa é tratada à parte: a falha numa não impede as outras e volta contada em `falhas` (a tela global
 * avisa; o detalhe vai para o log).
 */

export interface CompanyRoleSyncResult {
    empresas: number
    falhas: number
}

interface Actor {
    userId: string
    authId?: string
}

const auditActor = (actor?: Actor) => ({ userId: actor?.userId ?? COMPANY_ROLES_SYSTEM_USER, authId: actor?.authId })

interface CloneDoc {
    _id: Types.ObjectId
    companyId: Types.ObjectId
    nome: string
    descricao?: string
    cor?: string
    permissoes: string[]
    escopos?: string[]
    ativo: boolean
    set(path: string, value: unknown): void
    save(): Promise<unknown>
}

/** Global alterado: os clones sincronizados de todas as empresas recebem o conteúdo novo. */
export async function syncGlobalRoleUpdated(globalId: string, actor?: Actor): Promise<CompanyRoleSyncResult> {
    await dbConnect()
    const global = (await Role.findOne({ _id: globalId, companyId: null }).lean()) as unknown as GlobalRoleRow | null
    if (!global) return { empresas: 0, falhas: 0 }
    const content = cloneContentOf(global)
    const clones = (await Role.find({ origemRoleId: globalId, sincronizado: true, companyId: { $ne: null } })) as unknown as CloneDoc[]

    let empresas = 0
    let falhas = 0
    for (const clone of clones) {
        const companyId = String(clone.companyId)
        const antes = contentSnapshot(clone)
        try {
            Object.assign(clone, content)
            await clone.save()
            const depois = contentSnapshot(clone)
            if (JSON.stringify(antes) === JSON.stringify(depois)) continue
            empresas += 1
            await recordAudit({ companyId, ...auditActor(actor), entidade: "Perfil", entidadeId: String(clone._id), acao: "ATUALIZAR", antes, depois: { ...depois, origem: "sincronizacao" } })
            await notifyCompanyRolesChanged(companyId, String(clone._id))
        } catch (err) {
            falhas += 1
            loggerFor({ companyId }).error({ err, globalId }, "[company-roles] Falha ao sincronizar o perfil da empresa com o global")
        }
    }
    return { empresas, falhas }
}

/** Global novo: vira clone nas empresas que já nasceram, se ficar abaixo do perfil do dono e não for ignorado. */
export async function syncGlobalRoleCreated(globalId: string, actor?: Actor): Promise<CompanyRoleSyncResult> {
    await dbConnect()
    const globals = await loadGlobalRoleRows()
    const global = globals.find((row) => String(row._id) === globalId)
    if (!global) return { empresas: 0, falhas: 0 }
    const companies = (await Company.find({ perfisIniciadosEm: { $ne: null }, perfisIgnorados: { $ne: new Types.ObjectId(globalId) } })
        .select("_id criadaPor perfisIgnorados")
        .lean()) as unknown as Array<{ _id: Types.ObjectId; criadaPor?: string | null; perfisIgnorados?: Types.ObjectId[] }>

    let empresas = 0
    let falhas = 0
    for (const company of companies) {
        const companyId = String(company._id)
        try {
            const teto = ceilingOf(await resolveOwnerRoleRow({ companyId, criadaPor: company.criadaPor ?? null }, globals))
            if (!isCloneCandidate(global, teto, new Set((company.perfisIgnorados ?? []).map(String)))) continue
            if (await Role.exists({ companyId: company._id, origemRoleId: global._id })) continue
            // Perfil próprio da empresa com o mesmo slug: o clone ganha sufixo em vez de colidir para sempre.
            const slug = freeCloneSlug(global.slug, await companySlugs(company._id))
            let clone: { _id: unknown } | undefined
            try {
                ;[clone] = await Role.insertMany([
                    { ...cloneContentOf(global), companyId: company._id, slug, origemRoleId: global._id, sincronizado: true, posicaoHierarquia: global.posicao },
                ])
            } catch (err) {
                // Corrida com outra gravação (o clone já nasceu, ou o slug foi tomado agora): não é falha da sincronização.
                if (!isDuplicateKeyError(err)) throw err
                loggerFor({ companyId }).info({ globalId, slug }, "[company-roles] Clone do global novo não criado: chave já existe na empresa")
                continue
            }
            empresas += 1
            await recordAudit({
                companyId,
                ...auditActor(actor),
                entidade: "Perfil",
                entidadeId: String(clone!._id),
                acao: "CRIAR",
                depois: { origem: "sincronizacao", origemRoleId: globalId, sincronizado: true, ...contentSnapshot(cloneContentOf(global)) },
            })
            await notifyCompanyRolesChanged(companyId, String(clone!._id))
        } catch (err) {
            falhas += 1
            loggerFor({ companyId }).error({ err, globalId }, "[company-roles] Falha ao criar o perfil da empresa a partir do global novo")
        }
    }
    return { empresas, falhas }
}

/** Global excluído: os clones sincronizados se DESTACAM (passam a ser só da empresa) — nunca são apagados. */
export async function syncGlobalRoleDeleted(globalId: string, actor?: Actor): Promise<CompanyRoleSyncResult> {
    await dbConnect()
    const clones = (await Role.find({ origemRoleId: globalId, sincronizado: true, companyId: { $ne: null } }).select("_id companyId").lean()) as unknown as Array<{
        _id: Types.ObjectId
        companyId: Types.ObjectId
    }>
    let empresas = 0
    let falhas = 0
    for (const clone of clones) {
        const companyId = String(clone.companyId)
        try {
            await Role.updateOne({ _id: clone._id }, { $set: { sincronizado: false } })
            empresas += 1
            await recordAudit({
                companyId,
                ...auditActor(actor),
                entidade: "Perfil",
                entidadeId: String(clone._id),
                acao: "ATUALIZAR",
                antes: { sincronizado: true },
                depois: { sincronizado: false, origem: "sincronizacao", motivo: "perfil global excluído" },
            })
            await notifyCompanyRolesChanged(companyId, String(clone._id))
        } catch (err) {
            falhas += 1
            loggerFor({ companyId }).error({ err, globalId }, "[company-roles] Falha ao destacar o perfil da empresa do global excluído")
        }
    }
    return { empresas, falhas }
}
