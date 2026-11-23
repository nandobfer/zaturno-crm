import { dbConnect } from "@/lib/db"
import { User } from "@/lib/db/models/User"
import { recordAudit } from "@/lib/audit/record"
import { DomainError } from "@/lib/auth/company-route"
import { buildCrmAssignment, companyLinksOf } from "@/lib/auth/assignment"
import type { AuthContext } from "@/lib/auth/context"
import { loggerFor } from "@/lib/logger"
import { getAssignment, setAssignment } from "@/features/users/services/account-admin"
import type { OwnCompanyInput } from "../schemas"
import { assertSlugAvailable, createCompany, removeCompanyAfterFailedSetup } from "./company-service"
import { bootstrapCompanyRolesAfterCreate } from "@/features/company-roles/services/company-role-bootstrap"

/**
 * "Crie sua empresa" (ZC-11): quem entrou pela primeira vez com o Google (`users.empresaPendente`) cria a própria
 * empresa e fica vinculado a ela, sem precisar de `companies.edit`. Ordem: slug livre → reserva atômica da pendência
 * (dois cliques ou duas abas criam UMA empresa) → empresa (auditada) → vínculo acrescentado aos cargos atuais. Falhou
 * depois da reserva: a empresa é removida e a pendência volta.
 */

export const COMPANY_SETUP_DONE_CODE = "COMPANY_SETUP_DONE"
export const COMPANY_SETUP_DONE_MESSAGE = "Sua conta já tem uma empresa. Recarregue a página."

export async function completeCompanySetup(auth: Pick<AuthContext, "user" | "userId" | "authId">, input: OwnCompanyInput): Promise<{ companyId: string; slug: string }> {
    await dbConnect()
    // Sempre a conta REAL (`auth.user`): a marca e o vínculo são de quem está logado, nunca do alvo de "visualizar como".
    const userId = String(auth.user._id)
    const authId = auth.user.authId
    const actor = { userId, authId }
    if (auth.user.empresaPendente !== true) throw new DomainError(409, COMPANY_SETUP_DONE_MESSAGE, COMPANY_SETUP_DONE_CODE)
    await assertSlugAvailable(input.slug)

    const claimed = await User.findOneAndUpdate({ _id: userId, empresaPendente: true }, { $set: { empresaPendente: false } }, { returnDocument: "after" }).lean()
    if (!claimed) throw new DomainError(409, COMPANY_SETUP_DONE_MESSAGE, COMPANY_SETUP_DONE_CODE)

    let companyId: string | null = null
    let result: { companyId: string; slug: string }
    try {
        const company = await createCompany({ nome: input.nome, slug: input.slug, ativa: true }, actor, { criadaPor: userId })
        companyId = company.id
        const current = await getAssignment(authId)
        const before = companyLinksOf(current)
        const empresas = [...before, { companyId: company.id, filiais: [], regionais: [] }]
        await setAssignment(authId, buildCrmAssignment(current.roles, empresas))
        await recordAudit({
            companyId: company.id,
            userId,
            authId,
            entidade: "Usuario",
            entidadeId: userId,
            acao: "ATUALIZAR",
            antes: { empresas: before.map((link) => link.companyId), empresaPendente: true },
            depois: { empresas: empresas.map((link) => link.companyId), empresaPendente: false, origem: "google" },
        })
        loggerFor({ companyId: company.id, userId }).info({ slug: company.slug }, "[auth] Empresa criada pela própria conta (Google)")
        result = { companyId: company.id, slug: company.slug }
    } catch (error) {
        if (companyId) await removeCompanyAfterFailedSetup(companyId, actor, "falha ao vincular a conta do Google à empresa")
        await User.updateOne({ _id: userId }, { $set: { empresaPendente: true } })
        throw error
    }
    // ZC-26: perfis da empresa nascem com o dono já vinculado (teto = perfil dele). Falha não desfaz a empresa.
    await bootstrapCompanyRolesAfterCreate(result.companyId, actor)
    return result
}
