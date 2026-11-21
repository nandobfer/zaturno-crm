import { Types } from "mongoose"
import { User, type IUser } from "@/lib/db/models/User"
import { createAuditContext } from "@/lib/db/plugins/audit.plugin"
import { hashPassword } from "@/lib/auth/password"
import { parseCrmAssignment, type CrmAssignment } from "@/lib/auth/assignment"
import { getAccessControl } from "@/lib/auth/access"

/**
 * Operações de conta e atribuições usadas pela gestão de usuários (porta única, fácil de simular nos
 * testes). As atribuições (cargos + vínculos empresa/filial) ficam no perfil (`users.atribuicao`),
 * pelo store do `@nandobfer/perfix`.
 */

/**
 * Ids de um usuário novo: o `_id` do perfil é gerado antes do insert e a conta do Auth.js usa o mesmo
 * valor (`users.authId = String(_id)`), então a sessão (`session.user.id`) aponta direto para o perfil.
 */
export function newAccountIds(): { _id: Types.ObjectId; authId: string } {
    const _id = new Types.ObjectId()
    return { _id, authId: String(_id) }
}

export interface NewAccountProfile {
    nome: string
    email: string
    telefone?: string
    ativo?: boolean
    /** Senha em texto puro (vira `senhaHash`); sem senha = só entra pelo Google. */
    senha?: string | null
    /** Aceite dos termos gravado junto com o perfil (autocadastro, ZC-9). */
    aceiteTermos?: { versao: number; aceitoEm: Date } | null
    /** Falta criar a própria empresa (primeiro login com Google, ZC-11). */
    empresaPendente?: boolean
    /** Ids já gerados (`newAccountIds`), quando outra gravação precisa do autor antes da conta existir (ZC-11). */
    ids?: { _id: Types.ObjectId; authId: string }
}

/**
 * Porta ÚNICA de criação de conta + perfil (cadastro do admin, lote, autocadastro e primeiro login
 * com Google): ids pré-gerados, hash da senha, perfil e atribuição. O hash nunca volta no retorno. Se a atribuição
 * falhar, o perfil recém-criado é apagado (nunca fica conta sem cargos nem vínculos) e o erro segue.
 */
export async function createProfileWithAccount(input: NewAccountProfile, assignment: CrmAssignment, auditUserId: string) {
    const ids = input.ids ?? newAccountIds()
    const senhaHash = input.senha ? await hashPassword(input.senha) : null
    const profile = new User({
        ...ids,
        nome: input.nome,
        email: input.email,
        telefone: input.telefone ?? "",
        ativo: input.ativo ?? true,
        senhaHash,
        aceiteTermos: input.aceiteTermos ?? null,
        empresaPendente: input.empresaPendente === true,
    })
    profile.set("_auditContext", createAuditContext(auditUserId))
    await profile.save()
    try {
        await setAssignment(ids.authId, assignment)
    } catch (error) {
        await User.deleteOne({ _id: ids._id })
        throw error
    }
    const { senhaHash: _omit, ...row } = profile.toObject() as Record<string, unknown> & { senhaHash?: unknown }
    void _omit
    return row as unknown as IUser
}

export async function getAssignment(authId: string): Promise<CrmAssignment> {
    return parseCrmAssignment(await getAccessControl().assignments.get(authId))
}

export async function setAssignment(authId: string, assignment: CrmAssignment): Promise<void> {
    await getAccessControl().assignments.set(authId, assignment)
}

/** Todas as atribuições dos usuários, por conta (`authId`). */
export async function listAssignments(): Promise<Map<string, CrmAssignment>> {
    const rows = (await getAccessControl().assignments.list?.()) ?? []
    return new Map(rows.map((row) => [row.userId, parseCrmAssignment(row.assignment)]))
}

/** Quantos usuários cada empresa tem (pelas atribuições). Falha na leitura → contagem vazia. */
export async function countUsersByCompany(): Promise<Map<string, number>> {
    const counts = new Map<string, number>()
    const assignments = await listAssignments().catch(() => new Map<string, CrmAssignment>())
    for (const assignment of assignments.values()) {
        for (const link of assignment.extra?.empresas ?? []) counts.set(link.companyId, (counts.get(link.companyId) ?? 0) + 1)
    }
    return counts
}
