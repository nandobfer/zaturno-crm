import { dbConnect } from "@/lib/db"
import { User } from "@/lib/db/models/User"
import { recordAudit } from "@/lib/audit/record"
import { DomainError } from "@/lib/auth/company-route"
import { buildCrmAssignment } from "@/lib/auth/assignment"
import { logger } from "@/lib/logger"
import { createProfileWithAccount } from "@/features/users/services/account-admin"
import type { SignUpInput } from "../schemas"
import { LEGAL_VERSION_OUTDATED_CODE, LEGAL_VERSION_OUTDATED_MESSAGE } from "@/features/legal/constants"
import { signupRequirements, signupRoleIds } from "./signup-settings"

/**
 * Contas criadas pela própria pessoa (cópia do `register` e do `findOrCreateGoogleUser` do dndicas):
 * autocadastro em `/sign-up` e primeiro login com Google. Recebem o perfil padrão da integração
 * Autenticação, sem empresa vinculada; o admin vincula as empresas depois (perfil que não restringe
 * `empresa` já alcança todas). Mesma porta de criação do cadastro pelo admin (`createProfileWithAccount`).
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

async function auditSelfCreated(row: { _id: unknown; authId: string; email: string }, roles: string[], origem: "autocadastro" | "google", aceiteTermos?: { versao: number; aceitoEm: string }) {
    await recordAudit({
        userId: String(row._id),
        authId: row.authId,
        entidade: "Usuario",
        entidadeId: String(row._id),
        acao: "CRIAR",
        depois: { email: row.email, cargos: roles, empresas: [], origem, ...(origem === "autocadastro" ? { senhaInicial: true } : {}), ...(aceiteTermos ? { aceiteTermos } : {}) },
    })
    logger.info({ userId: String(row._id), origem }, "[auth] Conta criada pelo próprio usuário")
}

/**
 * Autocadastro, já com o aceite da versão vigente dos termos (ZC-9). @throws {DomainError} 409 e-mail já usado; 409
 * `LEGAL_VERSION_OUTDATED` quando a tela aceitou uma versão que não é mais a vigente; 503 `SIGNUP_UNAVAILABLE` sem
 * perfil padrão ou sem termos publicados.
 */
export async function registerAccount(input: SignUpInput): Promise<{ id: string; email: string }> {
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
        return { id: String(row._id), email: row.email }
    } catch (error) {
        // Corrida entre a checagem e o insert: o mesmo conflito vira 409, nunca 500.
        if (isDuplicateKey(error)) throw new DomainError(409, DUPLICATE_ACCOUNT_MESSAGE, "EMAIL_TAKEN")
        throw error
    }
}

export interface GoogleProfileInput {
    email?: string | null
    name?: string | null
}

export type GoogleAccountOutcome =
    | { status: "ok"; user: { id: string; email: string; name: string }; created: boolean }
    | { status: "inactive" }
    | { status: "no-email" }

/**
 * Primeiro login com Google: e-mail já cadastrado entra na conta existente (se ativa); e-mail novo cria a
 * conta com o perfil padrão (sem senha — entra só pelo Google). O aceite dos termos acontece na primeira tela depois
 * de entrar (ZC-9). @throws {DomainError} 503 `SIGNUP_UNAVAILABLE` quando precisaria criar e não há perfil padrão
 * ou termos publicados.
 */
export async function findOrCreateGoogleAccount(profile: GoogleProfileInput): Promise<GoogleAccountOutcome> {
    const email = profile.email?.trim().toLowerCase() ?? ""
    if (!email) return { status: "no-email" }
    await dbConnect()

    const existing = await User.findOne({ email }).select("_id authId nome email ativo").lean()
    if (existing) {
        if (existing.ativo === false) return { status: "inactive" }
        await User.updateOne({ _id: existing._id }, { $set: { ultimoAcesso: new Date() } })
        return { status: "ok", user: { id: existing.authId, email: existing.email, name: existing.nome }, created: false }
    }

    const roles = await signupRoleIds()
    const nome = profile.name?.trim().slice(0, 100) || email.split("@")[0] || email
    try {
        const row = await createProfileWithAccount({ nome: nome.length >= 2 ? nome : email, email }, buildCrmAssignment(roles, []), "google-signin")
        await User.updateOne({ _id: row._id }, { $set: { ultimoAcesso: new Date() } })
        await auditSelfCreated(row, roles, "google")
        return { status: "ok", user: { id: row.authId, email: row.email, name: row.nome }, created: true }
    } catch (error) {
        if (!isDuplicateKey(error)) throw error
        // Duas abas no primeiro login: a outra criou a conta; entra nela.
        const raced = await User.findOne({ email }).select("_id authId nome email ativo").lean()
        if (!raced || raced.ativo === false) return { status: "inactive" }
        return { status: "ok", user: { id: raced.authId, email: raced.email, name: raced.nome }, created: false }
    }
}
