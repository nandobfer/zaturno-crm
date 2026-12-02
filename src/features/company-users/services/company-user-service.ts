import { Types } from "mongoose"
import { canManageUser, type RoleLike } from "@nandobfer/perfix"
import { dbConnect } from "@/lib/db"
import { User } from "@/lib/db/models/User"
import { recordAudit } from "@/lib/audit/record"
import { DomainError } from "@/lib/auth/company-route"
import { resolveCompanyAccess, type CompanyContext } from "@/lib/auth/context"
import { getGlobalRolesByIds } from "@/lib/auth/access"
import { buildCrmAssignment, companyLinksOf, type CompanyLink, type CrmAssignment } from "@/lib/auth/assignment"
import { getCompanyLogoUrl } from "@/lib/companies/logo"
import { publishCompanyEvent } from "@/lib/pusher/channels"
import { loggerFor } from "@/lib/logger"
import { listBranches } from "@/features/companies/services/branch-service"
import { listRegions } from "@/features/companies/services/region-service"
import { createProfileWithAccount, getAssignment, listAssignments, setAssignment } from "@/features/users/services/account-admin"
import { forgetCompanyMembersCache } from "@/features/users/services/company-members"
import { assertCanReceiveInvite, assertInviteAvailable, hierarchyRoles, inviterOf, pendingPasswordIds, resolveRoles, rolesMap, validateCompanyLinks } from "@/features/users/services/user-admin-service"
import { inviteAccount, inviteAvailability, notifyAccountCreated, type InviteResultDto } from "@/features/auth/services/account-invites"
import { companyRoleOptionIds, listCompanyRoleOptions } from "@/features/company-roles/services/company-role-service"
import { assertUsersFit, notifyTotalChanged } from "@/features/company-plan/services/plan-limits"
import { COMPANY_USERS_EVENT } from "../constants"
import type { CompanyUserCreateInput, CompanyUserLinkInput, CompanyUserLinkUpdate } from "../schemas"
import type { CompanyUserDto, CompanyUserLinkResult, CompanyUserLookupDto, CompanyUserOptionsDto, CompanyUserUnlinkResult, CreatedCompanyUserDto, RoleChipDto } from "../types"

/**
 * Usuários da empresa (ZC-17), dentro do CRM e sem a Administração global:
 * - lista só quem tem vínculo com ESTA empresa (`users.atribuicao.extra.empresas`);
 * - convite por e-mail: conta existente → só ganha o vínculo; inexistente → conta nova já vinculada, SEM perfil
 *   global (só os perfis desta empresa);
 * - editar = perfis, regionais e filiais DESTA empresa; remover = tira só o vínculo (conta e outras empresas
 *   intactas);
 * - perfis que a empresa dá (ZC-26): só os perfis DA EMPRESA e o perfil do dono, sempre com a regra de concessão
 *   do perfix; valem só dentro desta empresa (D1). Ninguém mexe em quem tem perfil acima (globais + desta empresa)
 *   nem no próprio vínculo.
 */

const HIERARCHY_MESSAGE = "Este usuário tem um perfil acima do seu"

interface ProfileRow {
    _id: Types.ObjectId
    authId: string
    nome: string
    email: string
    ativo: boolean
    fotoKey?: string | null
    ultimoAcesso?: Date | null
}

const PROFILE_FIELDS = "_id authId nome email ativo fotoKey ultimoAcesso"

const chip = (roles: ReadonlyMap<string, RoleLike>) => (id: string): RoleChipDto => {
    const role = roles.get(id)
    return { id, nome: role?.nome ?? "Perfil removido", cor: role?.cor ?? "cinza" }
}

const linkOf = (assignment: CrmAssignment, companyId: string) => companyLinksOf(assignment).find((link) => link.companyId === companyId)

const linkSnapshot = (link: CompanyLink | undefined) =>
    link ? { perfis: [...(link.cargos ?? [])].sort(), filiais: [...link.filiais].sort(), regionais: [...link.regionais].sort() } : null

function canManage(ctx: CompanyContext, assignment: CrmAssignment, roles: ReadonlyMap<string, RoleLike>): boolean {
    return canManageUser(ctx.auth.roles, hierarchyRoles(assignment, roles, ctx.companyId))
}

const NO_PENDING: ReadonlySet<string> = new Set()

async function toDto(ctx: CompanyContext, profile: ProfileRow, assignment: CrmAssignment, roles: ReadonlyMap<string, RoleLike>, pending: ReadonlySet<string> = NO_PENDING): Promise<CompanyUserDto> {
    const link = linkOf(assignment, ctx.companyId)
    // Só os GLOBAIS decidem o acesso a outras empresas (D1, ZC-26): um perfil da empresa aqui nunca dá "all".
    const globais = assignment.roles
        .map((id) => roles.get(id))
        .filter((role): role is RoleLike => Boolean(role) && role!.ativo !== false && !(role as { companyId?: string | null }).companyId)
    return {
        id: String(profile._id),
        nome: profile.nome,
        email: profile.email,
        ativo: profile.ativo !== false,
        fotoUrl: (await getCompanyLogoUrl(profile.fotoKey)) ?? "",
        ultimoAcesso: profile.ultimoAcesso ? profile.ultimoAcesso.toISOString() : null,
        cargos: (link?.cargos ?? []).map(chip(roles)),
        cargosGlobais: assignment.roles.map(chip(roles)),
        filiais: link?.filiais ?? [],
        regionais: link?.regionais ?? [],
        acessoTodasEmpresas: resolveCompanyAccess(globais) === "all",
        gerenciavel: canManage(ctx, assignment, roles),
        aguardandoSenha: pending.has(String(profile._id)),
    }
}

export async function listCompanyUsers(ctx: CompanyContext): Promise<CompanyUserDto[]> {
    await dbConnect()
    const assignments = await listAssignments()
    const linked = new Map([...assignments].filter(([, assignment]) => Boolean(linkOf(assignment, ctx.companyId))))
    if (linked.size === 0) return []
    const profiles = (await User.find({ authId: { $in: [...linked.keys()] } }).select(PROFILE_FIELDS).sort({ nome: 1 }).lean()) as unknown as ProfileRow[]
    const [roles, pending] = await Promise.all([rolesMap(linked.values()), pendingPasswordIds(profiles.map((profile) => profile._id))])
    return Promise.all(profiles.map((profile) => toDto(ctx, profile, linked.get(profile.authId)!, roles, pending)))
}

async function findByEmail(email: string): Promise<ProfileRow | null> {
    await dbConnect()
    return (await User.findOne({ email: email.trim().toLowerCase() }).select(PROFILE_FIELDS).lean()) as unknown as ProfileRow | null
}

async function findById(id: string): Promise<ProfileRow> {
    if (!Types.ObjectId.isValid(id)) throw new DomainError(404, "Usuário não encontrado")
    await dbConnect()
    const profile = (await User.findById(id).select(PROFILE_FIELDS).lean()) as unknown as ProfileRow | null
    if (!profile) throw new DomainError(404, "Usuário não encontrado")
    return profile
}

/** Busca por e-mail: devolve só se existe, o nome, se já é da empresa e se quem busca pode administrá-lo. */
export async function lookupCompanyUser(ctx: CompanyContext, email: string): Promise<CompanyUserLookupDto> {
    const profile = await findByEmail(email)
    if (!profile) return { existe: false, nome: null, jaVinculado: false, gerenciavel: true, id: null }
    const assignment = await getAssignment(profile.authId)
    const jaVinculado = Boolean(linkOf(assignment, ctx.companyId))
    return {
        existe: true,
        nome: profile.nome,
        jaVinculado,
        gerenciavel: canManage(ctx, assignment, await rolesMap([assignment])),
        id: jaVinculado ? String(profile._id) : null,
    }
}

/** Perfis que esta empresa pode dar — os dela + o do dono (com o bloqueio do perfix) — e as regionais e filiais dela. */
export async function companyUserOptions(ctx: CompanyContext): Promise<CompanyUserOptionsDto> {
    const [roles, branches, regions, convite] = await Promise.all([
        listCompanyRoleOptions(ctx),
        listBranches(ctx.companyId),
        listRegions(ctx.companyId),
        inviteAvailability(),
    ])
    return { roles, branches, regions, convite }
}

/**
 * Perfis pedidos para o vínculo (ZC-26): os ACRESCENTADOS precisam ser perfis ativos desta empresa ou o do dono (400
 * `INVALID_ROLE`); os que o vínculo já tinha continuam aceitos. Tudo passa pela regra de concessão do perfix (403
 * `ROLE_ESCALATION`).
 */
async function resolveCompanyRoles(ctx: CompanyContext, requested: string[], current: readonly string[]): Promise<string[]> {
    const atuais = new Set(current)
    const permitidos = await companyRoleOptionIds(ctx)
    if (!requested.every((id) => atuais.has(id) || permitidos.has(id))) {
        throw new DomainError(400, "Escolha perfis ativos desta empresa", "INVALID_ROLE")
    }
    return (await resolveRoles(ctx.auth, requested, current, ctx.companyId)) ?? [...current]
}

async function buildLink(ctx: CompanyContext, input: CompanyUserLinkUpdate, current: readonly string[]): Promise<CompanyLink> {
    const link = { companyId: ctx.companyId, filiais: [...new Set(input.filiais)], regionais: [...new Set(input.regionais)] }
    await validateCompanyLinks([link])
    return { ...link, cargos: await resolveCompanyRoles(ctx, [...new Set(input.cargos)], current) }
}

/** Depois de gravar: seletores de responsável e telas abertas refletem na hora. */
async function afterChange(ctx: CompanyContext, userId: string, action: string) {
    forgetCompanyMembersCache()
    loggerFor({ companyId: ctx.companyId, userId: ctx.auth.userId }).info({ alvo: userId, action }, "[company-users] Vínculo alterado")
    await publishCompanyEvent({ companyId: ctx.companyId, filialId: null, event: COMPANY_USERS_EVENT, payload: { userId } })
}

async function audit(ctx: CompanyContext, entidadeId: string, acao: "CRIAR" | "ATUALIZAR", antes: Record<string, unknown> | undefined, depois: Record<string, unknown>) {
    await recordAudit({ companyId: ctx.companyId, userId: ctx.auth.userId, authId: ctx.auth.authId, entidade: "Usuario", entidadeId, acao, antes, depois })
}

/** Conta existente: só ganha o vínculo com esta empresa (repetir não duplica nem altera). */
export async function linkExistingUser(ctx: CompanyContext, input: CompanyUserLinkInput): Promise<CompanyUserLinkResult> {
    const profile = await findByEmail(input.email)
    if (!profile) throw new DomainError(404, "Nenhum usuário com este e-mail. Cadastre a pessoa.", "USER_NOT_FOUND")
    const current = await getAssignment(profile.authId)
    if (linkOf(current, ctx.companyId)) {
        return { status: "already-linked", user: await toDto(ctx, profile, current, await rolesMap([current])) }
    }
    if (!canManage(ctx, current, await rolesMap([current]))) throw new DomainError(403, HIERARCHY_MESSAGE, "HIERARCHY")

    const link = await buildLink(ctx, input, [])
    // Um vínculo novo ocupa uma vaga do plano (incluídas + vagas adicionais): 409 `PLAN_LIMIT_REACHED` sem espaço.
    await assertUsersFit([ctx.companyId])
    const next = buildCrmAssignment(current.roles, [...companyLinksOf(current), link])
    await setAssignment(profile.authId, next)
    await audit(ctx, String(profile._id), "ATUALIZAR", { empresa: null }, { empresa: ctx.companyId, vinculo: linkSnapshot(link) })
    await afterChange(ctx, String(profile._id), "vincular")
    notifyTotalChanged(ctx.companyId, "usuarios")
    return { status: "linked", user: await toDto(ctx, profile, next, await rolesMap([next])) }
}

/** Quem ainda não tem conta: conta nova já vinculada a esta empresa, só com os perfis dela (sem perfil global). */
export async function createCompanyUser(ctx: CompanyContext, input: CompanyUserCreateInput): Promise<CreatedCompanyUserDto> {
    if (await findByEmail(input.email)) throw new DomainError(409, "Já existe um usuário com este e-mail", "EMAIL_TAKEN")
    const link = await buildLink(ctx, input, [])
    await assertUsersFit([ctx.companyId])
    // ZC-82: convite indisponível → 409 antes de criar (nunca sobra conta sem senha e sem e-mail).
    await assertInviteAvailable(input.acesso)
    const convite = input.acesso === "convite"
    const assignment = buildCrmAssignment([], [link])
    const row = (await createProfileWithAccount(
        { nome: input.nome, email: input.email, telefone: input.telefone, ativo: true, senha: convite ? null : input.senha },
        assignment,
        ctx.auth.authId,
    )) as unknown as ProfileRow
    // Só o fato (senha inicial definida ou convite); nunca o valor, o hash nem o token.
    await audit(ctx, String(row._id), "CRIAR", undefined, {
        nome: row.nome,
        email: row.email,
        origem: "empresa",
        empresa: ctx.companyId,
        vinculo: linkSnapshot(link),
        ...(convite ? { convite: true } : { senhaInicial: true }),
    })
    await afterChange(ctx, String(row._id), "criar")
    notifyTotalChanged(ctx.companyId, "usuarios")
    const conviteResult = convite ? await inviteAccount(row.authId, inviterOf(ctx.auth)) : null
    // Conta com senha inicial: confirmação de cadastro em segundo plano (no convite, o e-mail é o próprio convite).
    if (!convite) void notifyAccountCreated({ accountId: row.authId, nome: input.nome, email: input.email, actorId: ctx.auth.userId })
    const dto = await toDto(ctx, row, assignment, await rolesMap([assignment]), convite ? new Set([String(row._id)]) : NO_PENDING)
    return { ...dto, convite: conviteResult }
}

/**
 * Reenvia o convite de quem, vinculado a esta empresa, ainda não definiu a senha (ZC-82): as mesmas regras do vínculo
 * (não é o próprio, não está acima); conta inativa, senha já definida ou convite indisponível → 409.
 */
export async function resendCompanyUserInvite(ctx: CompanyContext, id: string): Promise<InviteResultDto> {
    const { profile } = await loadManagedLink(ctx, id, "SELF_INVITE", "Você não pode reenviar o convite para si mesmo")
    await assertCanReceiveInvite(profile)
    const result = await inviteAccount(profile.authId, inviterOf(ctx.auth))
    loggerFor({ companyId: ctx.companyId, userId: ctx.auth.userId }).info({ alvo: id, enviado: result.enviado }, "[company-users] Convite reenviado")
    return result
}

/** Carrega o alvo já vinculado e confere as regras comuns (não é o próprio, não está acima). */
async function loadManagedLink(ctx: CompanyContext, id: string, selfCode: string, selfMessage: string) {
    if (id === ctx.auth.userId) throw new DomainError(409, selfMessage, selfCode)
    const profile = await findById(id)
    const current = await getAssignment(profile.authId)
    const link = linkOf(current, ctx.companyId)
    if (!link) throw new DomainError(404, "Usuário não encontrado")
    if (!canManage(ctx, current, await rolesMap([current]))) throw new DomainError(403, HIERARCHY_MESSAGE, "HIERARCHY")
    return { profile, current, link }
}

/** Perfis, regionais e filiais DESTA empresa; os demais vínculos e os perfis globais ficam intactos. */
export async function updateCompanyLink(ctx: CompanyContext, id: string, input: CompanyUserLinkUpdate): Promise<CompanyUserDto> {
    const { profile, current, link } = await loadManagedLink(ctx, id, "SELF_LINK", "Você não pode alterar o próprio vínculo com a empresa")
    const nextLink = await buildLink(ctx, input, link.cargos ?? [])
    const next = buildCrmAssignment(current.roles, companyLinksOf(current).map((item) => (item.companyId === ctx.companyId ? nextLink : item)))
    const antes = linkSnapshot(link)
    const depois = linkSnapshot(nextLink)
    if (JSON.stringify(antes) !== JSON.stringify(depois)) {
        await setAssignment(profile.authId, next)
        await audit(ctx, id, "ATUALIZAR", { empresa: ctx.companyId, vinculo: antes }, { empresa: ctx.companyId, vinculo: depois })
        await afterChange(ctx, id, "editar")
    }
    return toDto(ctx, profile, next, await rolesMap([next]))
}

/** Tira SÓ o vínculo com esta empresa: a conta e o acesso às outras empresas continuam. */
export async function unlinkCompanyUser(ctx: CompanyContext, id: string): Promise<CompanyUserUnlinkResult> {
    const { profile, current, link } = await loadManagedLink(ctx, id, "SELF_UNLINK", "Você não pode remover o próprio vínculo com a empresa")
    const next = buildCrmAssignment(current.roles, companyLinksOf(current).filter((item) => item.companyId !== ctx.companyId))
    await setAssignment(profile.authId, next)
    await audit(ctx, id, "ATUALIZAR", { empresa: ctx.companyId, vinculo: linkSnapshot(link) }, { empresa: null })
    await afterChange(ctx, id, "desvincular")
    const globais = (await getGlobalRolesByIds(current.roles)).filter((role) => role.ativo !== false)
    return { id, continuaComAcesso: resolveCompanyAccess(globais) === "all" }
}
