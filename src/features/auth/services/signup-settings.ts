import { evaluateRoleAssignment, getUngrantableKeys, toRoleLike, WILDCARD, type RoleLike } from "@nandobfer/perfix"
import { z } from "zod"
import { dbConnect } from "@/lib/db"
import { AuthSettings, AUTH_SETTINGS_ID } from "@/lib/db/models/AuthSettings"
import { Role } from "@/lib/db/models/Role"
import { comPosicao } from "@/lib/db/models/RoleHierarchy"
import { ADMIN_ROLE_SLUG } from "@/lib/permissions/bootstrap-roles"
import { catalog } from "@/lib/permissions/catalog"
import { DomainError } from "@/lib/auth/company-route"
import { resolveCompanyAccess, type AuthContext } from "@/lib/auth/context"
import { recordAudit } from "@/lib/audit/record"
import { logger } from "@/lib/logger"
import { currentLegalVersion } from "@/lib/auth/terms"

/**
 * Perfil padrão dos novos usuários (cópia das regras do `settings.ts` do Perfix no dndicas, na
 * integração "Perfix" do CRM desde a ZC-71; o documento `auth_settings` é o mesmo de antes). Vale para o autocadastro (`/sign-up`) e para o primeiro login com
 * Google. Sem perfil padrão válido o cadastro fica indisponível (`SIGNUP_UNAVAILABLE`), e também sem termos de uso
 * publicados na integração "Termos e privacidade" (ZC-9, falha fechado, como no Ciliar).
 *
 * Perfil válido: existe, está ativo, não é o Administrador, não tem o coringa `*` e RESTRINGE o escopo `empresa`
 * (ZC-11, decisão do dono): quem se cadastra sozinho cria a própria empresa e só alcança as empresas vinculadas —
 * a sua. Perfil sem a restrição alcançaria todas as empresas ativas, então não serve de padrão (cadastro fechado).
 */

export const SIGNUP_UNAVAILABLE_CODE = "SIGNUP_UNAVAILABLE"
export const SIGNUP_UNAVAILABLE_MESSAGE = "Cadastro indisponível: configure um perfil padrão válido na integração Perfix."
export const SIGNUP_PASSWORD_DISABLED_MESSAGE = "Cadastro por e-mail e senha desligado: entre com o Google."
export const SIGNUP_NO_TERMS_MESSAGE = "Cadastro indisponível: publique os termos de uso e a política de privacidade na integração Termos e privacidade."

export interface SignupRoleOption {
    id: string
    nome: string
    cor: string
}

export interface SignupSettingsDto {
    defaultRoleId: string | null
    version: number
    /** Há termos de uso publicados? Sem eles o cadastro fica fechado mesmo com perfil padrão (ZC-9). */
    termosPublicados: boolean
    roleOptions: SignupRoleOption[]
}

export const signupSettingsSchema = z
    .object({
        defaultRoleId: z.string().regex(/^[a-f0-9]{24}$/, "Perfil inválido").nullable(),
        version: z.number().int().min(0),
    })
    .strict()
export type SignupSettingsInput = z.infer<typeof signupSettingsSchema>

/**
 * Pode ser perfil padrão? (ativo, sem Administrador, sem `*` e restringindo o escopo `empresa`, pela mesma regra do
 * contexto de acesso, `resolveCompanyAccess`). Regra única da tela e do servidor.
 */
export function isValidSignupRole(role: RoleLike | null | undefined): boolean {
    return (
        Boolean(role) &&
        role!.ativo !== false &&
        role!.slug !== ADMIN_ROLE_SLUG &&
        !role!.permissoes.includes(WILDCARD) &&
        resolveCompanyAccess([role!]) === "linked"
    )
}

async function loadRoles(): Promise<RoleLike[]> {
    const rows = await Role.find({ companyId: null }).lean()
    return (await comPosicao(rows as unknown as Array<Record<string, unknown> & { _id: unknown }>)).map((row) => toRoleLike(row))
}

/** Id do perfil padrão. @throws {DomainError} 503 `SIGNUP_UNAVAILABLE` sem perfil válido. */
export async function getDefaultRoleId(): Promise<string> {
    await dbConnect()
    const settings = await AuthSettings.findById(AUTH_SETTINGS_ID).lean()
    const role = settings?.defaultRoleId ? (await loadRoles()).find((item) => item.id === settings.defaultRoleId) : null
    if (!isValidSignupRole(role)) {
        logger.warn({ defaultRoleId: settings?.defaultRoleId ?? null, code: SIGNUP_UNAVAILABLE_CODE }, "Cadastro bloqueado: perfil padrão indisponível")
        throw new DomainError(503, SIGNUP_UNAVAILABLE_MESSAGE, SIGNUP_UNAVAILABLE_CODE)
    }
    return role!.id
}

/**
 * Versão vigente dos termos (o aceite do cadastro é dela). `fresh` (padrão) lê o banco: use ao gravar; a exibição
 * (`isSignupAvailable`, página pública) usa a versão guardada por 10 s. @throws {DomainError} 503 `SIGNUP_UNAVAILABLE`
 * sem termos.
 */
export async function requirePublishedTerms({ fresh = true }: { fresh?: boolean } = {}): Promise<number> {
    const versao = await currentLegalVersion({ fresh })
    if (versao < 1) {
        logger.warn({ code: SIGNUP_UNAVAILABLE_CODE }, "Cadastro bloqueado: termos de uso não publicados")
        throw new DomainError(503, SIGNUP_NO_TERMS_MESSAGE, SIGNUP_UNAVAILABLE_CODE)
    }
    return versao
}

/** O que uma conta nova recebe: os cargos (perfil padrão) e a versão vigente dos termos, lida uma vez do banco. */
export async function signupRequirements(): Promise<{ roleIds: string[]; versaoTermos: number }> {
    const roleId = await getDefaultRoleId()
    return { roleIds: [roleId], versaoTermos: await requirePublishedTerms() }
}

/** Cargos de uma conta nova (autocadastro ou primeiro login com Google). Exige termos publicados. */
export async function signupRoleIds(): Promise<string[]> {
    return (await signupRequirements()).roleIds
}

/** O cadastro está aberto? (perfil padrão válido e termos publicados). Nunca lança. */
/**
 * Autocadastro por e-mail e senha (`/sign-up` e `POST /api/auth/register`): exige o método "E-mail e senha" ligado na
 * integração Autenticação. @throws {DomainError} 503 `SIGNUP_UNAVAILABLE` com o método desligado.
 */
export async function assertPasswordSignupEnabled(): Promise<void> {
    const { getSignInMethods } = await import("./auth-integration")
    if (!(await getSignInMethods()).emailPassword) throw new DomainError(503, SIGNUP_PASSWORD_DISABLED_MESSAGE, SIGNUP_UNAVAILABLE_CODE)
}

/** O formulário de autocadastro (e-mail e senha) está aberto? Perfil padrão válido, termos publicados e o método ligado. */
export async function isPasswordSignupAvailable(): Promise<boolean> {
    try {
        await assertPasswordSignupEnabled()
    } catch {
        return false
    }
    return isSignupAvailable()
}

export async function isSignupAvailable(): Promise<boolean> {
    try {
        await getDefaultRoleId()
        // Só exibição (página pública e telas de entrada): a versão guardada basta, sem ir ao banco a cada visita.
        await requirePublishedTerms({ fresh: false })
        return true
    } catch {
        return false
    }
}

export async function getSignupSettings(): Promise<SignupSettingsDto> {
    await dbConnect()
    const [settings, roles, termos] = await Promise.all([AuthSettings.findById(AUTH_SETTINGS_ID).lean(), loadRoles(), currentLegalVersion({ fresh: true })])
    return {
        defaultRoleId: settings?.defaultRoleId ?? null,
        version: settings?.version ?? 0,
        termosPublicados: termos > 0,
        roleOptions: roles
            .filter(isValidSignupRole)
            .sort((a, b) => a.posicao - b.posicao)
            .map((role) => ({ id: role.id, nome: role.nome, cor: role.cor ?? "cinza" })),
    }
}

/**
 * Troca o perfil padrão. Quem salva só escolhe um perfil que ele próprio poderia atribuir (hierarquia
 * e piso de chaves sensíveis), pois o padrão é concedido a toda conta nova. Versão otimista: 409
 * quando outra pessoa salvou antes.
 */
export async function updateSignupSettings(input: SignupSettingsInput, caller: AuthContext): Promise<{ defaultRoleId: string | null; version: number }> {
    await dbConnect()
    if (input.defaultRoleId) {
        const roles = await loadRoles()
        const role = roles.find((item) => item.id === input.defaultRoleId)
        if (!isValidSignupRole(role)) throw new DomainError(400, "Selecione um perfil ativo, que não seja administrador e que restrinja o escopo empresa.", "INVALID_ROLE")
        const assignment = evaluateRoleAssignment({ catalog, callerCargos: caller.roles, requested: [role!.id], current: [], loaded: roles })
        if (assignment.status !== "ok" || getUngrantableKeys(caller.effective, role!.permissoes).length > 0) {
            throw new DomainError(403, "Você não pode definir como padrão um perfil com permissões que não pode conceder.", "ROLE_ESCALATION")
        }
    }

    const before = await AuthSettings.findById(AUTH_SETTINGS_ID).lean()
    const currentVersion = before?.version ?? 0
    if (currentVersion !== input.version) throw new DomainError(409, "A configuração foi alterada por outra pessoa. Recarregue e revise antes de salvar.", "VERSION_CONFLICT")
    const $set = { defaultRoleId: input.defaultRoleId, updatedBy: caller.userId, updatedAt: new Date() }
    const result = before
        ? await AuthSettings.updateOne({ _id: AUTH_SETTINGS_ID, version: input.version }, { $set, $inc: { version: 1 } })
        : await AuthSettings.updateOne({ _id: AUTH_SETTINGS_ID }, { $setOnInsert: { ...$set, version: 1 } }, { upsert: true })
    const applied = before ? result.matchedCount > 0 : result.upsertedCount > 0
    if (!applied) throw new DomainError(409, "A configuração foi alterada por outra pessoa. Recarregue e revise antes de salvar.", "VERSION_CONFLICT")

    await recordAudit({
        userId: caller.userId,
        authId: caller.authId,
        entidade: "ConfiguracaoCadastro",
        entidadeId: AUTH_SETTINGS_ID,
        acao: "ATUALIZAR",
        antes: { defaultRoleId: before?.defaultRoleId ?? null },
        depois: { defaultRoleId: input.defaultRoleId, origem: "perfix" },
    })
    logger.info({ by: caller.userId, defaultRoleId: input.defaultRoleId }, "[perfix] Perfil padrão do cadastro alterado")
    return { defaultRoleId: input.defaultRoleId, version: currentVersion + 1 }
}
