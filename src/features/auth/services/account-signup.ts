import { dbConnect } from "@/lib/db"
import { User } from "@/lib/db/models/User"
import { recordAudit } from "@/lib/audit/record"
import { DomainError } from "@/lib/auth/company-route"
import { buildCrmAssignment } from "@/lib/auth/assignment"
import { logger } from "@/lib/logger"
import { createProfileWithAccount, newAccountIds } from "@/features/users/services/account-admin"
import { assertSlugAvailable, createCompany, removeCompanyAfterFailedSetup } from "@/features/companies/services/company-service"
import { bootstrapCompanyRolesAfterCreate } from "@/features/company-roles/services/company-role-bootstrap"
import type { SignUpInput, SignUpWithCompanyInput } from "../schemas"
import { LEGAL_VERSION_OUTDATED_CODE, LEGAL_VERSION_OUTDATED_MESSAGE } from "@/features/legal/constants"
import { assertPasswordSignupEnabled, signupRequirements, signupRoleIds } from "./signup-settings"
import { notifyAccountCreated } from "./account-invites"

/**
 * Contas criadas pela própria pessoa (cópia do `register` e do `findOrCreateGoogleUser` do dndicas):
 * autocadastro em `/sign-up` e primeiro login com Google. Recebem o perfil padrão da integração
 * Autenticação (sempre restrito ao escopo `empresa`). Desde a ZC-11 a conta nasce com a própria empresa: no
 * `/sign-up`, as duas são gravadas juntas (`registerAccountWithCompany`); no Google, a conta nasce com
 * `empresaPendente` e a pessoa cria a empresa depois de entrar (`completeCompanySetup`). Mesma porta de criação do
 * cadastro pelo admin (`createProfileWithAccount`). ZC-82: toda conta nova daqui recebe a confirmação de cadastro
 * por e-mail (módulo Autenticação), em segundo plano — o cadastro não espera o SMTP nem falha por causa dele.
 */

export const DUPLICATE_ACCOUNT_MESSAGE = "Já existe uma conta com este e-mail."

const isDuplicateKey = (error: unknown) => (error as { code?: unknown } | null)?.code === 11000

/** Metadados seguros do erro para o log: nome, código e nomes dos campos do índice, nunca valores. */
export function errorMetadata(error: unknown) {
    const record = error && typeof error === "object" ? (error as { code?: unknown; keyPattern?: unknown; name?: unknown }) : null
    const fields = record?.keyPattern && typeof record.keyPattern === "object" ? Object.keys(record.keyPattern) : undefined
    return {
        errorName: typeof record?.name === "string" ? record.name : typeof error,
        code: record?.code ?? null,
        ...(fields?.length ? { fields } : {}),
    }
}

async function auditSelfCreated(
    row: { _id: unknown; authId: string; email: string },
    roles: string[],
    origem: "autocadastro" | "google",
    aceiteTermos?: { versao: number; aceitoEm: string },
    empresas: string[] = [],
) {
    await recordAudit({
        userId: String(row._id),
        authId: row.authId,
        entidade: "Usuario",
        entidadeId: String(row._id),
        acao: "CRIAR",
        depois: { email: row.email, cargos: roles, empresas, origem, ...(origem === "google" ? { empresaPendente: true } : {}), ...(origem === "autocadastro" ? { senhaInicial: true } : {}), ...(aceiteTermos ? { aceiteTermos } : {}) },
    })
    logger.info({ userId: String(row._id), origem, ...(empresas[0] ? { companyId: empresas[0] } : {}) }, "[auth] Conta criada pelo próprio usuário")
}

/**
 * Autocadastro, já com o aceite da versão vigente dos termos (ZC-9). @throws {DomainError} 409 e-mail já usado; 409
 * `LEGAL_VERSION_OUTDATED` quando a tela aceitou uma versão que não é mais a vigente; 503 `SIGNUP_UNAVAILABLE` sem
 * perfil padrão, sem termos publicados ou com o método "E-mail e senha" desligado na integração Autenticação.
 */
export async function registerAccount(input: SignUpInput): Promise<{ id: string; email: string }> {
    await assertPasswordSignupEnabled()
    await dbConnect()
    const { roleIds: roles, versaoTermos } = await signupRequirements()
    if (input.versaoTermos !== versaoTermos) throw new DomainError(409, LEGAL_VERSION_OUTDATED_MESSAGE, LEGAL_VERSION_OUTDATED_CODE)
    if (await User.exists({ email: input.email })) throw new DomainError(409, DUPLICATE_ACCOUNT_MESSAGE, "EMAIL_TAKEN")
    try {
        // O aceite nasce com o perfil (mesmo insert): nunca fica uma conta criada sem o aceite do formulário.
        const aceitoEm = new Date()
        const row = await createProfileWithAccount(
            { nome: input.nome, email: input.email, senha: input.senha, aceiteTermos: { versao: versaoTermos, aceitoEm } },
            buildCrmAssignment(roles, []),
            "self-signup",
        )
        await auditSelfCreated(row, roles, "autocadastro", { versao: versaoTermos, aceitoEm: aceitoEm.toISOString() })
        void notifyAccountCreated({ accountId: row.authId, nome: input.nome, email: row.email })
        return { id: String(row._id), email: row.email }
    } catch (error) {
        // Corrida entre a checagem e o insert: o mesmo conflito vira 409, nunca 500.
        if (isDuplicateKey(error)) throw new DomainError(409, DUPLICATE_ACCOUNT_MESSAGE, "EMAIL_TAKEN")
        throw error
    }
}

/**
 * Autocadastro com a empresa (ZC-11): a empresa (ativa, sem filiais) e a conta nascem juntas, com
 * `extra.empresas` = só a empresa criada, o perfil padrão e o aceite da versão vigente dos termos. E-mail e slug são
 * conferidos ANTES de gravar; se a conta falhar depois da empresa (inclusive na corrida do e-mail), a empresa é
 * removida — nunca sobra empresa nem conta órfã. @throws {DomainError} 409 `EMAIL_TAKEN`; 409 `SLUG_TAKEN`; 409
 * `LEGAL_VERSION_OUTDATED`; 503 `SIGNUP_UNAVAILABLE` (inclusive com o método "E-mail e senha" desligado).
 */
export async function registerAccountWithCompany(input: SignUpWithCompanyInput): Promise<{ id: string; email: string; companyId: string; slug: string }> {
    await assertPasswordSignupEnabled()
    await dbConnect()
    const { roleIds: roles, versaoTermos } = await signupRequirements()
    if (input.versaoTermos !== versaoTermos) throw new DomainError(409, LEGAL_VERSION_OUTDATED_MESSAGE, LEGAL_VERSION_OUTDATED_CODE)
    if (await User.exists({ email: input.email })) throw new DomainError(409, DUPLICATE_ACCOUNT_MESSAGE, "EMAIL_TAKEN")
    await assertSlugAvailable(input.empresa.slug)

    // A conta ainda não existe, mas a auditoria da empresa já leva o autor real: os ids são gerados antes.
    const ids = newAccountIds()
    const actor = { userId: String(ids._id), authId: ids.authId }
    const company = await createCompany({ nome: input.empresa.nome, slug: input.empresa.slug, ativa: true }, actor, { criadaPor: actor.userId })
    let conta: { id: string; email: string }
    try {
        const aceitoEm = new Date()
        const row = await createProfileWithAccount(
            { ids, nome: input.nome, email: input.email, senha: input.senha, aceiteTermos: { versao: versaoTermos, aceitoEm } },
            buildCrmAssignment(roles, [{ companyId: company.id, filiais: [], regionais: [] }]),
            "self-signup",
        )
        await auditSelfCreated(row, roles, "autocadastro", { versao: versaoTermos, aceitoEm: aceitoEm.toISOString() }, [company.id])
        conta = { id: String(row._id), email: row.email }
    } catch (error) {
        await removeCompanyAfterFailedSetup(company.id, actor, "falha ao criar a conta do autocadastro")
        if (isDuplicateKey(error)) throw new DomainError(409, DUPLICATE_ACCOUNT_MESSAGE, "EMAIL_TAKEN")
        throw error
    }
    // ZC-26: só agora o dono existe (teto = perfil dele). Falha não desfaz o cadastro: a tela de perfis refaz.
    await bootstrapCompanyRolesAfterCreate(company.id, actor)
    void notifyAccountCreated({ accountId: ids.authId, nome: input.nome, email: conta.email })
    return { ...conta, companyId: company.id, slug: company.slug }
}

export interface GoogleProfileInput {
    /** `sub` estável da conta Google (`providerAccountId`). */
    sub?: string | null
    email?: string | null
    name?: string | null
}

export type GoogleAccountOutcome =
    | { status: "ok"; user: { id: string; email: string; name: string }; created: boolean }
    | { status: "inactive" }
    | { status: "no-email" }
    /** O e-mail já está vinculado a OUTRA conta Google: o vínculo nunca é trocado (ZC-71, como no Ciliar). */
    | { status: "linked-elsewhere" }

/**
 * Login com Google: conta vinculada pelo `sub` entra; e-mail já cadastrado entra na conta existente (se ativa) e grava o
 * vínculo — vinculado a outra conta Google é recusado; e-mail novo cria a
 * conta com o perfil padrão (sem senha — entra só pelo Google) e com `empresaPendente` (ZC-11). O aceite dos termos e
 * a criação da empresa acontecem nas primeiras telas depois de entrar (ZC-9, ZC-11). @throws {DomainError} 503 `SIGNUP_UNAVAILABLE` quando precisaria criar e não há perfil padrão
 * ou termos publicados.
 */
export async function findOrCreateGoogleAccount(profile: GoogleProfileInput): Promise<GoogleAccountOutcome> {
    const email = profile.email?.trim().toLowerCase() ?? ""
    if (!email) return { status: "no-email" }
    const sub = profile.sub?.trim() || null
    await dbConnect()

    // Conta já vinculada pelo `sub` entra mesmo que o e-mail do Google tenha mudado.
    const bySub = sub ? await User.findOne({ googleSub: sub }).select("_id authId nome email ativo").lean() : null
    if (bySub) {
        if (bySub.ativo === false) return { status: "inactive" }
        await User.updateOne({ _id: bySub._id }, { $set: { ultimoAcesso: new Date() } })
        return { status: "ok", user: { id: bySub.authId, email: bySub.email, name: bySub.nome }, created: false }
    }

    const existing = await User.findOne({ email }).select("_id authId nome email ativo +googleSub").lean()
    if (existing) {
        if (existing.ativo === false) return { status: "inactive" }
        if (sub && existing.googleSub && existing.googleSub !== sub) return { status: "linked-elsewhere" }
        // Primeiro login Google de uma conta que já existia: grava o vínculo (sem trocar um vínculo existente).
        await User.updateOne({ _id: existing._id }, { $set: { ultimoAcesso: new Date(), ...(sub && !existing.googleSub ? { googleSub: sub } : {}) } })
        return { status: "ok", user: { id: existing.authId, email: existing.email, name: existing.nome }, created: false }
    }

    const roles = await signupRoleIds()
    const nome = profile.name?.trim().slice(0, 100) || email.split("@")[0] || email
    try {
        const row = await createProfileWithAccount({ nome: nome.length >= 2 ? nome : email, email, empresaPendente: true }, buildCrmAssignment(roles, []), "google-signin")
        await User.updateOne({ _id: row._id }, { $set: { ultimoAcesso: new Date(), ...(sub ? { googleSub: sub } : {}) } })
        await auditSelfCreated(row, roles, "google")
        void notifyAccountCreated({ accountId: row.authId, nome: row.nome, email: row.email })
        return { status: "ok", user: { id: row.authId, email: row.email, name: row.nome }, created: true }
    } catch (error) {
        if (!isDuplicateKey(error)) throw error
        // Duas abas no primeiro login: a outra criou a conta; entra nela.
        const raced = await User.findOne({ email }).select("_id authId nome email ativo").lean()
        if (!raced || raced.ativo === false) return { status: "inactive" }
        return { status: "ok", user: { id: raced.authId, email: raced.email, name: raced.nome }, created: false }
    }
}
