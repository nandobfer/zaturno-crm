import { assertUsersFit, notifyTotalChanged } from "@/features/company-plan/services/plan-limits"
import { Types } from "mongoose"
import {
    canManageUser,
    evaluateRoleAssignment,
    getUnassignableRoles,
    toRoleLike,
    type RoleLike,
} from "@nandobfer/perfix"
import { dbConnect } from "@/lib/db"
import { User } from "@/lib/db/models/User"
import { Role } from "@/lib/db/models/Role"
import { Branch } from "@/lib/db/models/Branch"
import { Region } from "@/lib/db/models/Region"
import { Company } from "@/lib/db/models/Company"
import { comPosicao } from "@/lib/db/models/RoleHierarchy"
import { createAuditContext } from "@/lib/db/plugins/audit.plugin"
import { recordAudit } from "@/lib/audit/record"
import { diffSnapshots } from "@/lib/db/utils/auditSnapshot"
import { DomainError } from "@/lib/auth/company-route"
import { resolveCompanyAccess, type AuthContext } from "@/lib/auth/context"
import { getRolesByIds } from "@/lib/auth/access"
import { buildCrmAssignment, companyLinksOf, type CompanyLink, type CrmAssignment } from "@/lib/auth/assignment"
import { getCompanyLogoUrl } from "@/lib/companies/logo"
import { catalog } from "@/lib/permissions/catalog"
import { logger } from "@/lib/logger"
import type { UserCreateInput, UserInput, UserUpdate } from "../schemas"
import { UNASSIGNABLE_PROFILE_LABELS } from "../utils/profile-labels"
import { createProfileWithAccount, getAssignment, listAssignments, setAssignment } from "./account-admin"
import { inviteAccount, inviteAvailability, notifyAccountCreated, type InviteResultDto } from "@/features/auth/services/account-invites"
import { saveUserPhone } from "./user-phone-service"

/**
 * Administração de usuários (global).
 * - PERFIL no Mongo (`users`), com CARGOS e VÍNCULOS empresa/filial em `users.atribuicao` (store do
 *   `@nandobfer/perfix`, pela conta `authId`).
 * - Novo usuário = conta + perfil + atribuição (`createProfileWithAccount`): `authId = String(_id)` e a
 *   senha inicial vira `senhaHash` (bcrypt), nunca exposto nem auditado. No convite por e-mail (ZC-82) a conta nasce
 *   sem senha e a pessoa a define pelo link (`aguardandoSenha` até lá; "Reenviar convite").
 * - Celular: o admin grava só no CRM (`users.telefone`, WhatsApp).
 * - Regras do Smart Desk: hierarquia (ninguém administra quem está acima nem concede cargo acima
 *   do próprio, com piso de chaves sensíveis); ninguém altera os próprios cargos nem se desativa.
 * - Desativar = `ativo=false` no Mongo (bloqueia o acesso).
 * - Excluir = remove o perfil do Mongo, com a atribuição (definitivo).
 */

export interface AdminUserDto {
    id: string
    nome: string
    email: string
    ativo: boolean
    /** Celular em E.164 só com dígitos (vazio em usuários antigos). */
    telefone: string
    cargos: { id: string; nome: string; cor: string }[]
    /** Vínculos; `cargos` = perfis NESTA empresa (vazio = usa os perfis globais, ZC-17). */
    empresas: { companyId: string; filiais: string[]; regionais: string[]; cargos?: string[] }[]
    /** Perfis por empresa, com nome e cor (só os vínculos com perfil próprio). */
    cargosPorEmpresa: { companyId: string; cargos: { id: string; nome: string; cor: string }[] }[]
    /** Nenhum perfil ativo restringe o escopo `empresa`: acessa todas as empresas ativas. */
    acessoTodasEmpresas: boolean
    ultimoAcesso: string | null
    /** Foto do "Meu perfil" (URL assinada); vazio sem foto. */
    fotoUrl: string
    /** Quem lista pode administrar este usuário (hierarquia). Sem chamador informado: `true`. */
    gerenciavel: boolean
    /**
     * Conta sem senha e sem Google (ZC-82): cadastrada por convite e ainda sem a senha definida pelo link. A tela mostra
     * "Aguardando definir senha" e "Reenviar convite".
     */
    aguardandoSenha: boolean
}

/** Cadastro recém-feito: o usuário e, no acesso por convite, se o e-mail saiu (ZC-82). */
export type CreatedUserDto = AdminUserDto & { convite: InviteResultDto | null }

interface ProfileRow {
    _id: Types.ObjectId
    authId: string
    nome: string
    email: string
    ativo: boolean
    telefone?: string | null
    fotoKey?: string | null
    ultimoAcesso?: Date | null
}

async function toDto(
    profile: ProfileRow,
    assignment: CrmAssignment,
    empresas: CompanyLink[],
    roles: Map<string, RoleLike>,
    caller?: AuthContext,
    pending: ReadonlySet<string> = NO_PENDING,
): Promise<AdminUserDto> {
    const targetRoles = assignment.roles.map((id) => roles.get(id)).filter((role): role is RoleLike => Boolean(role))
    const roleChip = (id: string) => {
        const role = roles.get(id)
        return { id, nome: role?.nome ?? "Perfil removido", cor: role?.cor ?? "cinza" }
    }
    return {
        id: String(profile._id),
        nome: profile.nome,
        email: profile.email,
        ativo: profile.ativo,
        telefone: profile.telefone ?? "",
        cargos: assignment.roles.map(roleChip),
        empresas,
        cargosPorEmpresa: empresas.flatMap((link) => (link.cargos?.length ? [{ companyId: link.companyId, cargos: link.cargos.map(roleChip) }] : [])),
        acessoTodasEmpresas: resolveCompanyAccess(targetRoles.filter((role) => role.ativo !== false)) === "all",
        ultimoAcesso: profile.ultimoAcesso ? profile.ultimoAcesso.toISOString() : null,
        fotoUrl: (await getCompanyLogoUrl(profile.fotoKey)) ?? "",
        gerenciavel: caller ? canManageUser(caller.roles, hierarchyRoles(assignment, roles)) : true,
        aguardandoSenha: pending.has(String(profile._id)),
    }
}

const NO_PENDING: ReadonlySet<string> = new Set()

/**
 * Ids (`_id`) das contas sem senha e sem Google: aguardam a senha do convite (ZC-82). Só a existência dos campos é
 * consultada; o hash nunca sai do banco.
 */
export async function pendingPasswordIds(ids?: readonly unknown[]): Promise<Set<string>> {
    const filter: Record<string, unknown> = { senhaHash: null, googleSub: null }
    if (ids) filter._id = { $in: ids }
    const rows = (await User.find(filter).select({ _id: 1 }).lean()) as unknown as Array<{ _id: unknown }>
    return new Set(rows.map((row) => String(row._id)))
}

export const snapshot = (profile: Pick<ProfileRow, "nome" | "ativo" | "telefone">, roles: readonly string[], empresas: readonly CompanyLink[]) => ({
    nome: profile.nome,
    ativo: profile.ativo,
    telefone: profile.telefone ?? "",
    cargos: [...roles].sort(),
    empresas: empresas
        .map(
            (link) =>
                `${link.companyId}:${[...link.filiais].sort().join(",")}${link.regionais.length ? `|regionais:${[...link.regionais].sort().join(",")}` : ""}${
                    link.cargos?.length ? `|perfis:${[...link.cargos].sort().join(",")}` : ""
                }`,
        )
        .sort(),
})

const fullSnapshot = (profile: Pick<ProfileRow, "nome" | "ativo" | "telefone">, assignment: CrmAssignment) =>
    snapshot(profile, assignment.roles, companyLinksOf(assignment))

/** Perfis globais e por empresa das atribuições, por id (uma consulta). */
export async function rolesMap(assignments: Iterable<CrmAssignment>) {
    const ids = [...new Set([...assignments].flatMap((assignment) => [...assignment.roles, ...companyLinksOf(assignment).flatMap((link) => link.cargos ?? [])]))]
    return new Map((await getRolesByIds(ids)).map((role) => [role.id, role]))
}

/**
 * Perfis que contam na HIERARQUIA (ZC-17): os globais MAIS os de cada empresa (ou só os de `companyId`). Leitura
 * protetora: ninguém administra quem tem, em algum lugar, um perfil acima do seu.
 */
export function hierarchyRoles(assignment: CrmAssignment, roles: ReadonlyMap<string, RoleLike>, companyId?: string): RoleLike[] {
    const links = companyLinksOf(assignment).filter((link) => !companyId || link.companyId === companyId)
    const ids = [...new Set([...assignment.roles, ...links.flatMap((link) => link.cargos ?? [])])]
    return ids.map((id) => roles.get(id)).filter((role): role is RoleLike => Boolean(role) && role!.ativo !== false)
}

interface CompanyLinkSplit {
    /** Empresas que existem neste banco, com filiais/regionais filtradas para as existentes e da própria empresa. */
    locais: CompanyLink[]
    /** Empresas desconhecidas neste banco (apagadas): preservadas sem alteração. */
    externos: CompanyLink[]
}

type IdRow = { _id: unknown; companyId?: unknown }

/**
 * Só os vínculos com empresas que existem são administrados pela tela. Carrega em lote (3 consultas,
 * sem N+1) o que existe e devolve um separador puro.
 */
async function companyLinkSplitter(links: readonly CompanyLink[]): Promise<(list: readonly CompanyLink[]) => CompanyLinkSplit> {
    const companyIds = [...new Set(links.map((link) => link.companyId))]
    const known = new Set<string>()
    const branchOwner = new Map<string, string>()
    const regionOwner = new Map<string, string>()
    if (companyIds.length > 0) {
        const companies = (await Company.find({ _id: { $in: companyIds } }).select("_id").lean()) as unknown as IdRow[]
        for (const company of companies) known.add(String(company._id))
        const localLinks = links.filter((link) => known.has(link.companyId))
        const branchIds = [...new Set(localLinks.flatMap((link) => link.filiais))]
        const regionIds = [...new Set(localLinks.flatMap((link) => link.regionais))]
        const [branches, regions] = await Promise.all([
            branchIds.length
                ? (Branch.find({ _id: { $in: branchIds }, companyId: { $in: [...known] } }).select("_id companyId").lean() as unknown as Promise<IdRow[]>)
                : Promise.resolve([] as IdRow[]),
            regionIds.length
                ? (Region.find({ _id: { $in: regionIds }, companyId: { $in: [...known] }, ativa: true }).select("_id companyId").lean() as unknown as Promise<IdRow[]>)
                : Promise.resolve([] as IdRow[]),
        ])
        for (const branch of branches) branchOwner.set(String(branch._id), String(branch.companyId))
        for (const region of regions) regionOwner.set(String(region._id), String(region.companyId))
    }
    return (list) => {
        const split: CompanyLinkSplit = { locais: [], externos: [] }
        for (const link of list) {
            if (!known.has(link.companyId)) {
                split.externos.push(link)
                continue
            }
            split.locais.push({
                companyId: link.companyId,
                filiais: link.filiais.filter((id) => branchOwner.get(id) === link.companyId),
                regionais: link.regionais.filter((id) => regionOwner.get(id) === link.companyId),
                ...(link.cargos?.length ? { cargos: link.cargos } : {}),
            })
        }
        return split
    }
}

export async function splitCompanyLinks(links: readonly CompanyLink[]): Promise<CompanyLinkSplit> {
    return (await companyLinkSplitter(links))(links)
}

export async function listUsers(caller?: AuthContext): Promise<AdminUserDto[]> {
    await dbConnect()
    const profiles = (await User.find({}).sort({ nome: 1 }).lean()) as unknown as ProfileRow[]
    const assignments = await listAssignments()
    const resolved = profiles.map((profile) => assignments.get(profile.authId) ?? buildCrmAssignment([], []))
    const [roles, split, pending] = await Promise.all([rolesMap(resolved), companyLinkSplitter(resolved.flatMap(companyLinksOf)), pendingPasswordIds()])
    // A URL assinada é calculada localmente (sem rede), então uma por usuário não pesa.
    return Promise.all(
        profiles.map((profile, index) => {
            const assignment = resolved[index]!
            return toDto(profile, assignment, split(companyLinksOf(assignment)).locais, roles, caller, pending)
        }),
    )
}

/** Valida que cada empresa existe e que as filiais e regionais (ativas) pertencem à própria empresa. */
export async function validateCompanyLinks(links: readonly Pick<CompanyLink, "companyId" | "filiais" | "regionais">[]): Promise<void> {
    if (links.length === 0) return
    const companyIds = links.map((link) => link.companyId)
    const found = await Company.countDocuments({ _id: { $in: companyIds } })
    if (found !== companyIds.length) throw new DomainError(400, "Uma ou mais empresas não existem", "INVALID_COMPANY")
    for (const link of links) {
        if (link.filiais.length > 0) {
            const count = await Branch.countDocuments({ _id: { $in: link.filiais }, companyId: link.companyId })
            if (count !== new Set(link.filiais).size) {
                throw new DomainError(400, "Uma ou mais filiais não pertencem à empresa selecionada", "INVALID_BRANCH")
            }
        }
        if (link.regionais.length > 0) {
            const count = await Region.countDocuments({ _id: { $in: link.regionais }, companyId: link.companyId, ativa: true })
            if (count !== new Set(link.regionais).size) {
                throw new DomainError(400, "Uma ou mais regionais não pertencem à empresa selecionada ou estão inativas", "INVALID_REGION")
            }
        }
    }
}

/**
 * `companyId` ausente = perfis GLOBAIS (`users.atribuicao.roles`): só aceitam perfil global. Com `companyId` = perfis do
 * vínculo daquela empresa: aceitam global ou perfil DAQUELA empresa (ZC-26) — nunca o de outra empresa (400).
 */
export async function resolveRoles(caller: AuthContext, requested: string[] | undefined, current: readonly string[], companyId?: string): Promise<string[] | undefined> {
    if (requested === undefined) return undefined
    const loaded = await getRolesByIds([...requested, ...current])
    const atuais = new Set(current)
    const foraDoLugar = requested.filter((id) => {
        if (atuais.has(id)) return false
        const role = loaded.find((item) => item.id === id)
        return Boolean(role?.companyId) && role!.companyId !== companyId
    })
    if (foraDoLugar.length > 0) throw new DomainError(400, "Um ou mais perfis não existem ou estão inativos", "INVALID_ROLES")
    const result = evaluateRoleAssignment({ catalog, callerCargos: caller.roles, requested, current: [...current], loaded })
    if (result.status === "invalid-roles") throw new DomainError(400, "Um ou mais perfis não existem ou estão inativos", "INVALID_ROLES")
    if (result.status === "escalation") {
        const motivo = result.cargos[0]?.motivo
        throw new DomainError(403, motivo ? UNASSIGNABLE_PROFILE_LABELS[motivo] : "Você não pode conceder estes perfis", "ROLE_ESCALATION")
    }
    return result.status === "ok" ? result.cargos : undefined
}

type LinkInput = UserInput["empresas"][number]

/**
 * Perfis por empresa pedidos nos vínculos (ZC-17): ausentes mantêm os atuais; os pedidos passam pela mesma regra
 * de concessão do perfix (ninguém concede perfil acima do próprio). Devolve os vínculos completos.
 */
export async function resolveLinkRoles(caller: AuthContext, links: readonly LinkInput[], current: readonly CompanyLink[]): Promise<CompanyLink[]> {
    const result: CompanyLink[] = []
    for (const link of links) {
        const atual = current.find((item) => item.companyId === link.companyId)?.cargos ?? []
        const cargos = link.cargos === undefined ? atual : ((await resolveRoles(caller, link.cargos, atual, link.companyId)) ?? atual)
        result.push({ companyId: link.companyId, filiais: link.filiais, regionais: link.regionais, ...(cargos.length ? { cargos } : {}) })
    }
    return result
}

type NewProfileInput = Pick<UserInput, "nome" | "email" | "telefone" | "ativo"> & { senha?: string | null }

/** Usuário NOVO criado pela administração: conta (com a senha inicial, ou sem senha no convite), perfil e atribuição. */
export async function createAccountWithProfile(input: NewProfileInput, assignment: CrmAssignment, caller: AuthContext): Promise<ProfileRow> {
    return (await createProfileWithAccount(input, assignment, caller.authId)) as unknown as ProfileRow
}

/**
 * Convite pedido e indisponível (desligado, e-mail e senha desligado, SMTP sem host, sem URL pública): 409 ANTES de
 * criar a conta, para nunca sobrar conta sem senha e sem e-mail.
 */
export async function assertInviteAvailable(acesso: UserCreateInput["acesso"]): Promise<void> {
    if (acesso !== "convite") return
    const availability = await inviteAvailability()
    if (!availability.disponivel) throw new DomainError(409, availability.motivo ?? "O convite por e-mail não está disponível.", "INVITE_UNAVAILABLE")
}

/** Quem convida (nome no e-mail do convite). */
export const inviterOf = (caller: AuthContext) => ({ userId: caller.userId, nome: caller.user?.nome ?? null })

export async function createUser(input: UserCreateInput, caller: AuthContext): Promise<CreatedUserDto> {
    await dbConnect()
    if (await User.exists({ email: input.email })) throw new DomainError(409, "Já existe um usuário com este e-mail", "EMAIL_TAKEN")
    await assertInviteAvailable(input.acesso)
    const convite = input.acesso === "convite"
    await validateCompanyLinks(input.empresas)
    // Limite de usuários do plano de cada empresa vinculada (ZC-12).
    await assertUsersFit(input.empresas.map((link) => link.companyId))
    const cargos = (await resolveRoles(caller, input.cargos, [])) ?? []
    const locais = companyLinksOf(buildCrmAssignment([], await resolveLinkRoles(caller, input.empresas, [])))
    const assignment = buildCrmAssignment(cargos, locais)
    const row = await createAccountWithProfile(
        { nome: input.nome, email: input.email, telefone: input.telefone, ativo: input.ativo, senha: convite ? null : input.senha },
        assignment,
        caller,
    )

    await recordAudit({
        userId: caller.userId,
        authId: caller.authId,
        entidade: "Usuario",
        entidadeId: String(row._id),
        acao: "CRIAR",
        // Só o fato (senha inicial definida ou convite); nunca o valor, o hash nem o token.
        depois: { ...snapshot(row, cargos, locais), ...(convite ? { convite: true } : { senhaInicial: true }) },
    })
    for (const link of locais) notifyTotalChanged(link.companyId, "usuarios")
    // Convite: só depois da conta e da auditoria; a falha do e-mail não desfaz o cadastro (dá para reenviar).
    const conviteResult = convite && input.ativo ? await inviteAccount(row.authId, inviterOf(caller)) : convite ? { enviado: false, motivo: "Usuário inativo: ative-o e reenvie o convite." } : null
    // Conta com senha criada pela administração: confirmação de cadastro em segundo plano (o convite já é o e-mail dela).
    if (!convite && input.ativo) void notifyAccountCreated({ accountId: row.authId, nome: input.nome, email: input.email, actorId: caller.userId })
    const dto = await toDto(row, assignment, locais, await rolesMap([assignment]), undefined, convite ? new Set([String(row._id)]) : NO_PENDING)
    return { ...dto, convite: conviteResult }
}

/**
 * Reenvia o convite de quem ainda não definiu a senha (ZC-82): mesma hierarquia da edição; conta inativa ou que já
 * tem senha (ou entra pelo Google) responde 409. O link anterior deixa de valer.
 */
export async function resendUserInvite(id: string, caller: AuthContext): Promise<InviteResultDto> {
    if (!Types.ObjectId.isValid(id)) throw new DomainError(404, "Usuário não encontrado")
    await dbConnect()
    const profile = (await User.findById(id).lean()) as unknown as ProfileRow | null
    if (!profile) throw new DomainError(404, "Usuário não encontrado")
    const current = await getAssignment(profile.authId)
    if (!canManageUser(caller.roles, hierarchyRoles(current, await rolesMap([current])))) {
        throw new DomainError(403, "Este usuário tem um perfil acima do seu", "HIERARCHY")
    }
    await assertCanReceiveInvite(profile)
    return inviteAccount(profile.authId, inviterOf(caller))
}

/** Reenviar só vale para conta ativa que ainda aguarda a senha; e com o convite disponível. */
export async function assertCanReceiveInvite(profile: Pick<ProfileRow, "_id" | "ativo">): Promise<void> {
    if (profile.ativo === false) throw new DomainError(409, "Usuário inativo: ative-o antes de reenviar o convite.", "USER_INACTIVE")
    if (!(await pendingPasswordIds([profile._id])).has(String(profile._id))) {
        throw new DomainError(409, "Este usuário já definiu a senha (ou entra pelo Google): não há convite para reenviar.", "PASSWORD_ALREADY_SET")
    }
    await assertInviteAvailable("convite")
}

export async function updateUser(id: string, input: UserUpdate, caller: AuthContext): Promise<AdminUserDto> {
    if (!Types.ObjectId.isValid(id)) throw new DomainError(404, "Usuário não encontrado")
    await dbConnect()
    const profile = (await User.findById(id).lean()) as unknown as ProfileRow | null
    if (!profile) throw new DomainError(404, "Usuário não encontrado")

    const current = await getAssignment(profile.authId)
    if (!canManageUser(caller.roles, hierarchyRoles(current, await rolesMap([current])))) {
        throw new DomainError(403, "Este usuário tem um perfil acima do seu", "HIERARCHY")
    }

    const isSelf = id === caller.userId
    if (isSelf && input.ativo === false) throw new DomainError(409, "Você não pode desativar o próprio usuário", "SELF_DEACTIVATE")
    const cargos = isSelf ? undefined : await resolveRoles(caller, input.cargos, current.roles)
    // O payload só pode pedir empresas/filiais/regionais existentes; os vínculos externos da
    // atribuição atual não passam pela tela e voltam intactos.
    if (input.empresas) await validateCompanyLinks(input.empresas)
    const { locais, externos } = await splitCompanyLinks(companyLinksOf(current))
    const externalIds = new Set(externos.map((link) => link.companyId))

    // Celular só no CRM (WhatsApp).
    const telefoneMudou = input.telefone !== undefined && (await saveUserPhone(profile, input.telefone))
    const atual = telefoneMudou ? { ...profile, telefone: input.telefone } : profile

    // Os próprios perfis por empresa também não mudam pela própria edição (como os globais).
    const pedidas = input.empresas
        ? isSelf
            ? input.empresas.map((link) => ({ ...link, cargos: undefined }))
            : input.empresas
        : undefined
    const empresas = pedidas ? await resolveLinkRoles(caller, pedidas, companyLinksOf(current)) : locais
    const next = buildCrmAssignment(cargos ?? current.roles, [...empresas, ...externos])
    const nextLocais = companyLinksOf(next).filter((link) => !externalIds.has(link.companyId))
    // Grava também quando só a limpeza de filiais/regionais apagadas mudou algo (saneia a atribuição).
    const assignmentChanged = JSON.stringify(fullSnapshot(profile, next)) !== JSON.stringify(fullSnapshot(profile, current))
    // Empresa que entra no vínculo passa pelo limite de usuários do plano dela (ZC-12).
    const currentIds = new Set(companyLinksOf(current).map((link) => link.companyId))
    const joined = nextLocais.map((link) => link.companyId).filter((companyId) => !currentIds.has(companyId))
    if (assignmentChanged && joined.length > 0) await assertUsersFit(joined)
    if (assignmentChanged) await setAssignment(profile.authId, next)
    for (const companyId of joined) notifyTotalChanged(companyId, "usuarios")

    const $set: Record<string, unknown> = {}
    if (input.nome !== undefined) $set.nome = input.nome
    if (input.ativo !== undefined) $set.ativo = input.ativo
    const updated = Object.keys($set).length
        ? ((await User.findOneAndUpdate({ _id: id }, { $set, _auditContext: createAuditContext(caller.authId) }, { returnDocument: "after" }).lean()) as unknown as ProfileRow)
        : atual

    // Auditoria só da parte local: externos e a limpeza silenciosa não geram registro.
    const { antes, depois } = diffSnapshots(snapshot(profile, current.roles, locais), snapshot(updated, next.roles, nextLocais))
    if (Object.keys(depois).length > 0) {
        await recordAudit({ userId: caller.userId, authId: caller.authId, entidade: "Usuario", entidadeId: id, acao: "ATUALIZAR", antes, depois })
    }
    return toDto(updated, next, nextLocais, await rolesMap([next]))
}

/**
 * Exclusão DEFINITIVA (padrão do Smart Desk): remove o perfil do Mongo, com a atribuição. Ninguém se
 * exclui nem exclui quem está acima na hierarquia.
 * A auditoria guarda os dados anteriores. Para só bloquear o acesso, use desativar (`ativo=false`).
 */
export async function deleteUser(id: string, caller: AuthContext): Promise<void> {
    if (!Types.ObjectId.isValid(id)) throw new DomainError(404, "Usuário não encontrado")
    if (id === caller.userId) throw new DomainError(409, "Você não pode excluir sua própria conta", "SELF_DELETE")
    await dbConnect()
    const profile = (await User.findById(id).lean()) as unknown as ProfileRow | null
    if (!profile) throw new DomainError(404, "Usuário não encontrado")

    const current = await getAssignment(profile.authId)
    if (!canManageUser(caller.roles, hierarchyRoles(current, await rolesMap([current])))) {
        throw new DomainError(403, "Você não pode excluir um usuário acima do seu perfil", "HIERARCHY")
    }

    await User.deleteOne({ _id: id })

    await recordAudit({
        userId: caller.userId,
        authId: caller.authId,
        entidade: "Usuario",
        entidadeId: id,
        acao: "EXCLUIR",
        antes: { ...fullSnapshot(profile, current), email: profile.email },
    })
    logger.info({ userId: id, by: caller.userId }, "[users] Usuário excluído")
}

export interface AssignableRoleDto {
    id: string
    nome: string
    cor: string
    descricao: string | null
    /** Chaves do perfil (`*` = todas). */
    permissoes: string[]
    /** Escopos que o perfil restringe (sem `empresa` = acesso a todas as empresas). */
    escopos: string[]
    bloqueado: boolean
    motivo: string | null
}

/** Perfis ativos para escolher no formulário; `only` limita a lista (ex.: só os restritos à empresa, ZC-17). */
export async function listAssignableRoles(caller: AuthContext, only?: (role: RoleLike) => boolean): Promise<AssignableRoleDto[]> {
    await dbConnect()
    // Perfis GLOBAIS: os da empresa (ZC-26) só aparecem na tela da própria empresa.
    const rows = (await Role.find({ ativo: true, companyId: null }).lean()) as unknown as Array<Record<string, unknown>>
    const descricaoById = new Map(rows.map((row) => [String(row._id), typeof row.descricao === "string" && row.descricao ? row.descricao : null]))
    const roles = (await comPosicao(rows)).map(toRoleLike).filter((role) => !only || only(role))
    const blocked = new Map(getUnassignableRoles(catalog, caller.roles, roles).map((item) => [item.id, item.motivo]))
    return roles
        .sort((a, b) => a.posicao - b.posicao)
        .map((role) => ({
            id: role.id,
            nome: role.nome,
            cor: role.cor ?? "cinza",
            descricao: descricaoById.get(role.id) ?? null,
            permissoes: [...(role.permissoes ?? [])],
            escopos: [...(role.escopos ?? [])],
            bloqueado: blocked.has(role.id),
            motivo: blocked.get(role.id) ?? null,
        }))
}
