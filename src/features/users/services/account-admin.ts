import { Types } from "mongoose"
import { parseCrmAssignment, type CrmAssignment } from "@/lib/auth/assignment"
import { getAccessControl } from "@/lib/auth/access"

/**
 * Operações de conta e atribuições usadas pela gestão de usuários (porta única, fácil de simular nos
 * testes). As atribuições (cargos + vínculos empresa/filial) ficam no perfil (`users.atribuicao`),
 * pelo store do `@nandobfer/perfix`.
 */

/**
 * Id da conta de um usuário novo (`users.authId`).
 *
 * TODO(Auth.js): o id real da conta virá do Auth.js quando a autenticação entrar. Por enquanto é um
 * id gerado localmente. Ver `docs/todo-auth.md`.
 */
export function createAccountId(): string {
    return String(new Types.ObjectId())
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
