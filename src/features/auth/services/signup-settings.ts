import { evaluateRoleAssignment, getUngrantableKeys, toRoleLike, WILDCARD, type RoleLike } from "@nandobfer/perfix"
import { z } from "zod"
import { dbConnect } from "@/lib/db"
import { AuthSettings, AUTH_SETTINGS_ID } from "@/lib/db/models/AuthSettings"
import { Role } from "@/lib/db/models/Role"
import { comPosicao } from "@/lib/db/models/RoleHierarchy"
import { ADMIN_ROLE_SLUG } from "@/lib/permissions/bootstrap-roles"
import { catalog } from "@/lib/permissions/catalog"
import { DomainError } from "@/lib/auth/company-route"
import type { AuthContext } from "@/lib/auth/context"
import { recordAudit } from "@/lib/audit/record"
import { logger } from "@/lib/logger"

/**
 * Perfil padrão dos novos usuários (cópia das regras do `settings.ts` do Perfix no dndicas, na
 * integração "Autenticação" do CRM). Vale para o autocadastro (`/sign-up`) e para o primeiro login com
 * Google. Sem perfil padrão válido o cadastro fica indisponível (`SIGNUP_UNAVAILABLE`).
 *
 * Perfil válido: existe, está ativo, não é o Administrador e não tem o coringa `*`. Qualquer outro
 * perfil vale — inclusive um sem a restrição de escopo `empresa`, que alcança todas as empresas ativas
 * (decisão do dono; a tela avisa).
 */

export const SIGNUP_UNAVAILABLE_CODE = "SIGNUP_UNAVAILABLE"
export const SIGNUP_UNAVAILABLE_MESSAGE = "Cadastro indisponível: configure um perfil padrão válido na integração Autenticação."

export interface SignupRoleOption {
    id: string
    nome: string
    cor: string
    /** O perfil não restringe o escopo `empresa`: quem se cadastrar acessa todas as empresas ativas. */
    todasEmpresas: boolean
}

export interface SignupSettingsDto {
    defaultRoleId: string | null
    version: number
    roleOptions: SignupRoleOption[]
}

export const signupSettingsSchema = z
    .object({
        defaultRoleId: z.string().regex(/^[a-f0-9]{24}$/, "Perfil inválido").nullable(),
        version: z.number().int().min(0),
    })
    .strict()
export type SignupSettingsInput = z.infer<typeof signupSettingsSchema>

/** Pode ser perfil padrão? (ativo, sem Administrador e sem `*`). Regra única da tela e do servidor. */
export function isValidSignupRole(role: Pick<RoleLike, "slug" | "ativo" | "permissoes"> | null | undefined): boolean {
    return Boolean(role) && role!.ativo !== false && role!.slug !== ADMIN_ROLE_SLUG && !role!.permissoes.includes(WILDCARD)
}

async function loadRoles(): Promise<RoleLike[]> {
    const rows = await Role.find().lean()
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

/** Cargos de uma conta nova (autocadastro ou primeiro login com Google). */
export async function signupRoleIds(): Promise<string[]> {
    return [await getDefaultRoleId()]
}

/** O cadastro está aberto? (há perfil padrão válido). Nunca lança. */
export async function isSignupAvailable(): Promise<boolean> {
    try {
        await getDefaultRoleId()
        return true
    } catch {
        return false
    }
}

export async function getSignupSettings(): Promise<SignupSettingsDto> {
    await dbConnect()
    const [settings, roles] = await Promise.all([AuthSettings.findById(AUTH_SETTINGS_ID).lean(), loadRoles()])
    return {
        defaultRoleId: settings?.defaultRoleId ?? null,
        version: settings?.version ?? 0,
        roleOptions: roles
            .filter(isValidSignupRole)
            .sort((a, b) => a.posicao - b.posicao)
            .map((role) => ({ id: role.id, nome: role.nome, cor: role.cor ?? "cinza", todasEmpresas: !(role.escopos ?? []).includes("empresa") })),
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
        if (!isValidSignupRole(role)) throw new DomainError(400, "Selecione um perfil ativo que não seja administrador.", "INVALID_ROLE")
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
        depois: { defaultRoleId: input.defaultRoleId },
    })
    logger.info({ by: caller.userId, defaultRoleId: input.defaultRoleId }, "[auth] Perfil padrão do cadastro alterado")
    return { defaultRoleId: input.defaultRoleId, version: currentVersion + 1 }
}
