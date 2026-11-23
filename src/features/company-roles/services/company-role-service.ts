import { callerPosition, getUnassignableRoles, getUngrantableKeys, restrictedScopes, rolePosition, toRoleLike, type RoleLike } from "@nandobfer/perfix"
import { Types } from "mongoose"
import { dbConnect } from "@/lib/db"
import { Company } from "@/lib/db/models/Company"
import { Role } from "@/lib/db/models/Role"
import { User } from "@/lib/db/models/User"
import { createAuditContext } from "@/lib/db/plugins/audit.plugin"
import { recordAudit } from "@/lib/audit/record"
import { DomainError } from "@/lib/auth/company-route"
import type { CompanyContext } from "@/lib/auth/context"
import { companyLinksOf } from "@/lib/auth/assignment"
import { catalog, WILDCARD } from "@/lib/permissions/catalog"
import { forbiddenCompanyKeys, stripCompanyForbiddenKeys } from "@/lib/permissions/company-role-tree"
import { withPermissionDependencies } from "@/lib/permissions/dependencies"
import { scopes } from "@/lib/permissions/scopes"
import { accentInsensitivePattern } from "@/lib/text/search"
import { loggerFor } from "@/lib/logger"
import { ADMIN_ROLE_SLUG } from "@/lib/permissions/bootstrap-roles"
import { listAssignments } from "@/features/users/services/account-admin"
import type { AssignableRoleDto } from "@/features/users/services/user-admin-service"
import { slugifyRoleName } from "@/features/roles/utils/slug"
import type { IRole } from "@/features/roles/types"
import { companyRoleCreateSchema, companyRoleUpdateSchema, type CompanyRoleCreateData, type CompanyRoleUpdateData } from "../schemas"
import type { CompanyRoleDto, CompanyRolesListDto } from "../types"
import { ensureCompanyRoles } from "./company-role-bootstrap"
import { cloneContentOf, contentSnapshot, isBelowOwner, loadGlobalRoleRows, notifyCompanyRolesChanged, resolveOwnerRoleRow, type GlobalRoleRow, type OwnerRoleRow } from "./company-role-common"

/**
 * Perfis da EMPRESA (ZC-26) — tela `/{slug}/perfis` e opções da tela Usuários da empresa.
 *
 * - Tudo por `{ _id, companyId }`: perfil de outra empresa (ou global) → 404.
 * - O perfil do DONO (D3) aparece em leitura e é selecionável em Usuários; esta API nunca o altera (403). O dono é o
 *   perfil ativo mais alto de quem criou a empresa DENTRO dela (perfil da empresa no vínculo); sem ele, o global mais
 *   alto ou o Administrador. Nada no mesmo nível ou acima do dono aparece na lista, no detalhe (404) nem nas opções.
 * - A ordem da empresa É a hierarquia dela (P1, `posicaoHierarquia`). Quem tem `company.roles.edit` mexe só nos
 *   perfis ABAIXO do seu perfil mais alto nesta empresa (P2).
 * - Permissões: ninguém acrescenta o que não tem (403 `UNGRANTABLE`); Administração/Integrações e `*` nunca
 *   (400 `FORBIDDEN_PERMISSION_MODULE`); chaves do perfil que quem edita não tem são MANTIDAS (P3).
 * - Editar um clone sincronizado o DESTACA; "Restaurar do global" volta a sincronizar.
 * - Excluir com membros desta empresa → 409 `ROLE_HAS_MEMBERS` (D4); clone excluído entra em `perfisIgnorados`.
 */

const ENTIDADE = "Perfil"

interface CompanyRoleRow {
    _id: Types.ObjectId
    companyId: Types.ObjectId
    slug: string
    nome: string
    descricao?: string
    cor?: string
    permissoes: string[]
    escopos?: string[]
    ativo: boolean
    posicaoHierarquia?: number | null
    origemRoleId?: Types.ObjectId | null
    sincronizado?: boolean
    createdBy?: string
    updatedBy?: string
    createdAt?: Date
    updatedAt?: Date
}

interface CompanyRoleDoc extends CompanyRoleRow {
    set(path: string, value: unknown): void
    validate(): Promise<void>
    save(): Promise<unknown>
    deleteOne(): Promise<unknown>
    toObject(): CompanyRoleRow
}

export interface CompanyRoleListQuery {
    search?: string | null
    ativo?: boolean
}

const roleNotFound = () => new DomainError(404, "Perfil não encontrado", "ROLE_NOT_FOUND")
const ownerReadOnly = () => new DomainError(403, "O perfil do dono da empresa é só para leitura", "OWNER_ROLE_READ_ONLY")
const outOfReach = (message: string) => new DomainError(403, message, "HIERARCHY")

function assertObjectId(id: string) {
    if (!Types.ObjectId.isValid(id) || !/^[0-9a-fA-F]{24}$/.test(id)) throw new DomainError(400, "ID de perfil inválido", "INVALID_ID")
}

const positionOf = (row: Pick<CompanyRoleRow, "posicaoHierarquia">) => row.posicaoHierarquia ?? Number.POSITIVE_INFINITY

export const companyRoleLike = (row: CompanyRoleRow): RoleLike =>
    toRoleLike({ ...row, posicao: positionOf(row) } as unknown as Parameters<typeof toRoleLike>[0])

/** Posição de quem age nesta empresa (perfis do contexto da empresa; `*` = topo). */
const actorPosition = (ctx: CompanyContext) => callerPosition(ctx.auth.roles)

/** P2: o perfil está estritamente abaixo do perfil mais alto de quem age nesta empresa. */
export function isBelowActor(ctx: CompanyContext, role: RoleLike): boolean {
    return rolePosition(role) > actorPosition(ctx)
}

const canEditRole = (ctx: CompanyContext, row: CompanyRoleRow) => ctx.can("company.roles.edit") && isBelowActor(ctx, companyRoleLike(row))

/** Quantos usuários DESTA empresa têm cada perfil no vínculo (D4). */
async function membersInCompany(companyId: string): Promise<Map<string, number>> {
    const counts = new Map<string, number>()
    for (const assignment of (await listAssignments()).values()) {
        const link = companyLinksOf(assignment).find((item) => item.companyId === companyId)
        for (const id of new Set(link?.cargos ?? [])) counts.set(id, (counts.get(id) ?? 0) + 1)
    }
    return counts
}

async function ownerRow(ctx: CompanyContext, globals?: GlobalRoleRow[]): Promise<OwnerRoleRow | null> {
    return resolveOwnerRoleRow({ companyId: ctx.companyId, criadaPor: ctx.company.criadaPor ?? null }, globals ?? (await loadGlobalRoleRows()))
}

function ownerDto(owner: OwnerRoleRow, members: ReadonlyMap<string, number>): CompanyRoleDto {
    const coringa = owner.permissoes.includes(WILDCARD)
    return {
        _id: String(owner._id),
        slug: owner.slug,
        nome: owner.nome,
        descricao: owner.descricao ?? "",
        cor: (owner.cor ?? "cinza") as IRole["cor"],
        permissoes: coringa ? [WILDCARD] : stripCompanyForbiddenKeys(owner.permissoes),
        escopos: (owner.escopos ?? []) as IRole["escopos"],
        posicao: owner.posicao,
        ativo: owner.ativo !== false,
        usuariosCount: members.get(String(owner._id)) ?? 0,
        origem: "dono",
        somenteLeitura: true,
        origemRoleId: null,
    }
}

function toDto(ctx: CompanyContext, row: CompanyRoleRow, members: ReadonlyMap<string, number>, globalNames: ReadonlyMap<string, string>): CompanyRoleDto {
    const origemRoleId = row.origemRoleId ? String(row.origemRoleId) : null
    return {
        _id: String(row._id),
        slug: row.slug,
        nome: row.nome,
        descricao: row.descricao ?? "",
        cor: (row.cor ?? "cinza") as IRole["cor"],
        permissoes: [...row.permissoes],
        escopos: [...(row.escopos ?? [])] as IRole["escopos"],
        posicao: positionOf(row),
        ativo: row.ativo !== false,
        createdBy: row.createdBy,
        updatedBy: row.updatedBy,
        createdAt: row.createdAt ? new Date(row.createdAt).toISOString() : undefined,
        updatedAt: row.updatedAt ? new Date(row.updatedAt).toISOString() : undefined,
        usuariosCount: members.get(String(row._id)) ?? 0,
        origem: row.sincronizado ? "sincronizado" : "empresa",
        somenteLeitura: !canEditRole(ctx, row),
        origemRoleId,
        origemNome: origemRoleId ? (globalNames.get(origemRoleId) ?? null) : null,
    }
}

const matches = (query: CompanyRoleListQuery) => {
    const pattern = accentInsensitivePattern(query.search)
    const regex = pattern ? new RegExp(pattern, "i") : null
    return (role: { nome: string; descricao?: string; ativo: boolean }) =>
        (query.ativo === undefined || role.ativo === query.ativo) && (!regex || regex.test(role.nome) || regex.test(role.descricao ?? ""))
}

async function companyRows(companyId: string): Promise<CompanyRoleRow[]> {
    const rows = (await Role.find({ companyId }).lean()) as unknown as CompanyRoleRow[]
    return rows.sort((a, b) => positionOf(a) - positionOf(b) || a.nome.localeCompare(b.nome))
}

/** Lista: o perfil do dono no topo (leitura) e SÓ os perfis estritamente abaixo dele, na ordem (= hierarquia) da empresa. */
export async function listCompanyRoles(ctx: CompanyContext, query: CompanyRoleListQuery = {}): Promise<CompanyRolesListDto> {
    await ensureCompanyRoles(ctx.companyId, { userId: ctx.auth.userId, authId: ctx.auth.authId })
    await dbConnect()
    const [globals, rows, members] = await Promise.all([loadGlobalRoleRows(), companyRows(ctx.companyId), membersInCompany(ctx.companyId)])
    const owner = await ownerRow(ctx, globals)
    const globalNames = new Map(globals.map((row) => [String(row._id), row.nome]))
    const visible = rows.filter((row) => isBelowOwner(companyRoleLike(row), owner))
    const keep = matches(query)
    const roles = [
        ...(owner && keep({ nome: owner.nome, descricao: owner.descricao, ativo: owner.ativo !== false }) ? [ownerDto(owner, members)] : []),
        ...visible.filter(keep).map((row) => toDto(ctx, row, members, globalNames)),
    ]
    return { roles, total: roles.length }
}

async function loadCompanyRoleDoc(ctx: CompanyContext, id: string): Promise<CompanyRoleDoc> {
    assertObjectId(id)
    await dbConnect()
    const role = (await Role.findOne({ _id: id, companyId: ctx.companyId })) as unknown as CompanyRoleDoc | null
    if (!role) throw roleNotFound()
    return role
}

/** O id é o do perfil do dono (global ou da própria empresa)? (a API da empresa nunca o altera.) */
async function assertNotOwner(ctx: CompanyContext, id: string) {
    const owner = await ownerRow(ctx)
    if (owner && String(owner._id) === id) throw ownerReadOnly()
}

async function namesOf(authIds: Array<string | undefined>): Promise<(authId?: string) => string | null> {
    const ids = authIds.filter((value): value is string => Boolean(value))
    const perfis = ids.length ? ((await User.find({ authId: { $in: ids } }).select("authId nome").lean()) as unknown as Array<{ authId: string; nome: string }>) : []
    return (authId?: string) => perfis.find((perfil) => perfil.authId === authId)?.nome ?? null
}

/**
 * Detalhe do perfil. `includeOutsideOwner` é só para as mutações internas (PATCH/RESTARAR): quem está acima do dono
 * ainda pode editar um perfil que a leitura da empresa esconde, e a resposta devolve o que foi salvo.
 */
async function companyRoleDetail(ctx: CompanyContext, id: string, includeOutsideOwner: boolean): Promise<CompanyRoleDto> {
    assertObjectId(id)
    await dbConnect()
    const globals = await loadGlobalRoleRows()
    const members = await membersInCompany(ctx.companyId)
    const owner = await ownerRow(ctx, globals)
    if (owner && String(owner._id) === id) return ownerDto(owner, members)
    const role = await loadCompanyRoleDoc(ctx, id)
    const row = role.toObject()
    // Perfil no mesmo nível ou acima do dono não existe para a leitura da empresa.
    if (!includeOutsideOwner && !isBelowOwner(companyRoleLike(row), owner)) throw roleNotFound()
    const nomePor = await namesOf([row.createdBy, row.updatedBy])
    return {
        ...toDto(ctx, row, members, new Map(globals.map((item) => [String(item._id), item.nome]))),
        createdByNome: nomePor(row.createdBy),
        updatedByNome: nomePor(row.updatedBy),
    }
}

export async function getCompanyRole(ctx: CompanyContext, id: string): Promise<CompanyRoleDto> {
    return companyRoleDetail(ctx, id, false)
}

function assertCompanyKeys(permissoes: readonly string[] | undefined) {
    const proibidas = forbiddenCompanyKeys(permissoes ?? [])
    if (proibidas.length > 0) {
        throw new DomainError(400, "Perfis da empresa não podem ter permissões de Administração ou Integrações", "FORBIDDEN_PERMISSION_MODULE", proibidas)
    }
}

/** Monotonicidade: ninguém ACRESCENTA a um perfil o que não tem nesta empresa. */
function assertGrantable(ctx: CompanyContext, keys: readonly string[]) {
    const ungrantable = getUngrantableKeys(ctx.auth.effective, keys)
    if (ungrantable.length > 0) throw new DomainError(403, "Não é possível conceder permissões que você não possui", "UNGRANTABLE", ungrantable)
}

/**
 * Monotonicidade de ESCOPO: ninguém TIRA de um perfil uma restrição de dados (`filial`, `carteira`) que ele mesmo tem
 * nesta empresa — senão daria a outra pessoa um alcance que não tem. `antes` = escopos atuais do perfil (`null` ao
 * criar: o perfil precisa restringir tudo o que quem cria restringe). Restrição que o perfil já não tinha pode ficar
 * como está (não é elevação, como as chaves ocultas de P3).
 */
function assertScopesGrantable(ctx: CompanyContext, antes: readonly string[] | null, depois: readonly string[]) {
    const final = new Set(depois)
    const tinha = antes ? new Set(antes) : null
    const retiradas = restrictedScopes(scopes, ctx.auth.roles).filter((scope) => !final.has(scope) && (tinha === null || tinha.has(scope)))
    if (retiradas.length > 0) {
        throw new DomainError(403, "Não é possível tirar do perfil uma restrição de dados que você tem", "SCOPE_ESCALATION", retiradas)
    }
}

function permissionsOf(body: unknown): string[] | undefined {
    const permissoes = body && typeof body === "object" ? (body as { permissoes?: unknown }).permissoes : undefined
    return Array.isArray(permissoes) ? permissoes.filter((key): key is string => typeof key === "string") : undefined
}

function parse<T>(schema: { safeParse(value: unknown): { success: true; data: T } | { success: false; error: { issues: unknown } } }, body: unknown): T {
    assertCompanyKeys(permissionsOf(body))
    const parsed = schema.safeParse(body)
    if (!parsed.success) throw new DomainError(400, "Dados inválidos", "VALIDATION_ERROR", parsed.error.issues)
    return parsed.data
}

async function audit(ctx: CompanyContext, entidadeId: string, acao: "CRIAR" | "ATUALIZAR" | "EXCLUIR", antes?: Record<string, unknown>, depois?: Record<string, unknown>) {
    await recordAudit({ companyId: ctx.companyId, userId: ctx.auth.userId, authId: ctx.auth.authId, entidade: ENTIDADE, entidadeId, acao, antes, depois })
}

async function afterChange(ctx: CompanyContext, roleId: string | null, action: string) {
    loggerFor({ companyId: ctx.companyId, userId: ctx.auth.userId }).info({ roleId, action }, "[company-roles] Perfil da empresa alterado")
    await notifyCompanyRolesChanged(ctx.companyId, roleId)
}

/** Perfil novo entra no FIM da hierarquia da empresa (abaixo de todos os dela, do dono e de quem cria). */
async function nextPosition(ctx: CompanyContext, rows: readonly CompanyRoleRow[]): Promise<number> {
    const owner = await ownerRow(ctx)
    const finite = [
        ...rows.map(positionOf),
        owner ? owner.posicao : -1,
        actorPosition(ctx),
    ].filter((value) => Number.isFinite(value))
    return Math.floor(Math.max(-1, ...finite)) + 1
}

export async function createCompanyRole(ctx: CompanyContext, body: unknown): Promise<CompanyRoleDto> {
    const input = parse<CompanyRoleCreateData>(companyRoleCreateSchema, body)
    const data = { ...input, permissoes: withPermissionDependencies(input.permissoes) }
    const slug = slugifyRoleName(data.nome)
    if (!slug) throw new DomainError(400, "Nome inválido: não foi possível gerar um identificador", "INVALID_NAME")
    if (slug === ADMIN_ROLE_SLUG) throw new DomainError(409, "O perfil Administrador é reservado", "ADMIN_RESERVED")
    assertGrantable(ctx, data.permissoes)
    assertScopesGrantable(ctx, null, data.escopos)

    await ensureCompanyRoles(ctx.companyId, { userId: ctx.auth.userId, authId: ctx.auth.authId })
    await dbConnect()
    const rows = await companyRows(ctx.companyId)
    if (rows.some((row) => row.slug === slug)) throw new DomainError(409, `Já existe um perfil com o nome "${data.nome}"`, "ROLE_EXISTS")

    const role = new Role({
        ...data,
        descricao: data.descricao || "",
        slug,
        companyId: new Types.ObjectId(ctx.companyId),
        posicaoHierarquia: await nextPosition(ctx, rows),
        origemRoleId: null,
        sincronizado: false,
    }) as unknown as CompanyRoleDoc
    role.set("_auditContext", createAuditContext(ctx.auth.authId))
    try {
        await role.save()
    } catch (error) {
        if (error && typeof error === "object" && "code" in error && error.code === 11000) throw new DomainError(409, "Já existe um perfil com esse nome", "ROLE_EXISTS")
        throw error
    }
    const row = role.toObject()
    await audit(ctx, String(row._id), "CRIAR", undefined, { slug: row.slug, ...contentSnapshot(row) })
    await afterChange(ctx, String(row._id), "criar")
    return toDto(ctx, row, new Map(), new Map())
}

export async function updateCompanyRole(ctx: CompanyContext, id: string, body: unknown): Promise<CompanyRoleDto> {
    assertObjectId(id)
    await assertNotOwner(ctx, id)
    const role = await loadCompanyRoleDoc(ctx, id)
    if (!canEditRole(ctx, role.toObject())) throw outOfReach("Você não tem autoridade para editar este perfil")

    const data = parse<CompanyRoleUpdateData>(companyRoleUpdateSchema, body)
    if (data.permissoes) {
        data.permissoes = withPermissionDependencies(data.permissoes)
        // P3: preservar ou remover chave existente não eleva privilégio; só o ACRESCENTADO é conferido.
        const atuais = new Set(role.permissoes ?? [])
        assertGrantable(ctx, data.permissoes.filter((key) => !atuais.has(key)))
    }
    if (data.escopos) assertScopesGrantable(ctx, role.escopos ?? [], data.escopos)

    const antes = contentSnapshot(role.toObject())
    Object.assign(role, data)
    // Normaliza (escopos/permissões) antes de comparar: sem mudança real, nada é gravado nem destacado.
    await role.validate()
    if (JSON.stringify(antes) === JSON.stringify(contentSnapshot(role.toObject()))) return companyRoleDetail(ctx, id, true)

    const destacou = role.sincronizado === true
    if (destacou) role.sincronizado = false
    role.set("_auditContext", createAuditContext(ctx.auth.authId))
    await role.save()
    const row = role.toObject()
    await audit(ctx, id, "ATUALIZAR", { ...antes, ...(destacou ? { sincronizado: true } : {}) }, { ...contentSnapshot(row), ...(destacou ? { sincronizado: false } : {}) })
    await afterChange(ctx, id, destacou ? "destacar" : "editar")
    return companyRoleDetail(ctx, id, true)
}

export async function deleteCompanyRole(ctx: CompanyContext, id: string): Promise<{ id: string }> {
    assertObjectId(id)
    await assertNotOwner(ctx, id)
    const role = await loadCompanyRoleDoc(ctx, id)
    if (!canEditRole(ctx, role.toObject())) throw outOfReach("Você não tem autoridade para excluir este perfil")

    const membros = (await membersInCompany(ctx.companyId)).get(id) ?? 0
    if (membros > 0) throw new DomainError(409, "Não é possível excluir perfil com membros", "ROLE_HAS_MEMBERS", `${membros} usuário(s) associado(s)`)

    const antes = { slug: role.slug, origemRoleId: role.origemRoleId ? String(role.origemRoleId) : null, ...contentSnapshot(role.toObject()) }
    // Clone excluído: o global nunca volta a ser criado nesta empresa pela sincronização.
    if (role.origemRoleId) await Company.updateOne({ _id: ctx.companyId }, { $addToSet: { perfisIgnorados: role.origemRoleId } })
    await role.deleteOne()
    await audit(ctx, id, "EXCLUIR", antes)
    await afterChange(ctx, id, "excluir")
    return { id }
}

/**
 * Reordena por SPLICE (como a tela global): os perfis enviados reocupam, na ordem nova, as posições que já tinham.
 * Todo perfil que muda de posição precisa estar abaixo de quem reordena (P2); o perfil do dono (mesmo quando é um perfil
 * da empresa) não entra.
 */
export async function reorderCompanyRoles(ctx: CompanyContext, pedida: string[]): Promise<{ alterados: number }> {
    if (new Set(pedida).size !== pedida.length) throw new DomainError(400, "A ordem tem perfis repetidos", "DUPLICATED")
    const owner = await ownerRow(ctx)
    if (owner && pedida.includes(String(owner._id))) throw ownerReadOnly()
    await dbConnect()
    const rows = (await Role.find({ _id: { $in: pedida.filter((id) => Types.ObjectId.isValid(id)) }, companyId: ctx.companyId }).lean()) as unknown as CompanyRoleRow[]
    const byId = new Map(rows.map((row) => [String(row._id), row]))
    const ausentes = pedida.filter((id) => !byId.has(id))
    if (ausentes.length > 0) throw new DomainError(400, "Um ou mais perfis não foram encontrados", "ROLE_NOT_FOUND", ausentes)

    const slots = pedida.map((id) => positionOf(byId.get(id)!)).sort((a, b) => a - b)
    const alterados = pedida.map((id, index) => ({ id, antes: positionOf(byId.get(id)!), depois: slots[index]! })).filter((item) => item.antes !== item.depois)
    if (alterados.length === 0) return { alterados: 0 }

    const foraDoAlcance = alterados.filter((item) => !ctx.can("company.roles.edit") || !isBelowActor(ctx, companyRoleLike(byId.get(item.id)!)))
    if (foraDoAlcance.length > 0) throw new DomainError(403, "Você não pode reordenar perfis fora do seu alcance", "HIERARCHY", foraDoAlcance.map((item) => item.id))

    await Role.bulkWrite(
        alterados.map((item) => ({
            updateOne: { filter: { _id: new Types.ObjectId(item.id), companyId: new Types.ObjectId(ctx.companyId) }, update: { $set: { posicaoHierarquia: item.depois, updatedBy: ctx.auth.authId, updatedAt: new Date() } } },
        })),
    )
    await audit(
        ctx,
        "hierarquia",
        "ATUALIZAR",
        { ordem: [...pedida].sort((a, b) => positionOf(byId.get(a)!) - positionOf(byId.get(b)!)) },
        { ordem: pedida },
    )
    await afterChange(ctx, null, "reordenar")
    return { alterados: alterados.length }
}

/** "Restaurar do global": volta o conteúdo do original e a sincronização (cópia do sistema, como o nascimento). */
export async function restoreCompanyRole(ctx: CompanyContext, id: string): Promise<CompanyRoleDto> {
    assertObjectId(id)
    await assertNotOwner(ctx, id)
    const role = await loadCompanyRoleDoc(ctx, id)
    if (!canEditRole(ctx, role.toObject())) throw outOfReach("Você não tem autoridade para alterar este perfil")
    if (!role.origemRoleId) throw new DomainError(409, "Este perfil foi criado na empresa e não tem um perfil global de origem", "ORIGIN_MISSING")
    const global = (await Role.findOne({ _id: role.origemRoleId, companyId: null }).lean()) as unknown as GlobalRoleRow | null
    if (!global) throw new DomainError(409, "O perfil global de origem não existe mais", "ORIGIN_MISSING")

    // Restaurar é cópia do sistema, mas quem clica não pode ACRESCENTAR por ela o que não tem (mesma regra do PATCH):
    // chave nova do global que quem restaura não possui, ou restrição de dados dele que o global não tem.
    const content = cloneContentOf(global)
    const atuais = new Set(role.permissoes ?? [])
    assertGrantable(ctx, content.permissoes.filter((key) => !atuais.has(key)))
    assertScopesGrantable(ctx, role.escopos ?? [], content.escopos)

    const antes = { ...contentSnapshot(role.toObject()), sincronizado: role.sincronizado === true }
    Object.assign(role, content, { sincronizado: true })
    role.set("_auditContext", createAuditContext(ctx.auth.authId))
    await role.save()
    await audit(ctx, id, "ATUALIZAR", antes, { ...contentSnapshot(role.toObject()), sincronizado: true, origem: "restaurar-do-global" })
    await afterChange(ctx, id, "restaurar")
    return companyRoleDetail(ctx, id, true)
}

/**
 * Perfis que a tela Usuários da empresa oferece: os perfis ATIVOS da empresa ABAIXO do perfil de referência do dono + o
 * próprio perfil do dono (D3/regra 4), com o bloqueio da regra de concessão do perfix (hierarquia e chaves sensíveis) de
 * quem está atribuindo.
 */
export async function listCompanyRoleOptions(ctx: CompanyContext): Promise<AssignableRoleDto[]> {
    await ensureCompanyRoles(ctx.companyId, { userId: ctx.auth.userId, authId: ctx.auth.authId })
    await dbConnect()
    const [rows, owner] = await Promise.all([companyRows(ctx.companyId), ownerRow(ctx)])
    const options: Array<{ like: RoleLike; descricao: string | null }> = [
        ...(owner && owner.ativo !== false ? [{ like: toRoleLike(owner), descricao: owner.descricao || null }] : []),
        ...rows.filter((row) => row.ativo !== false && isBelowOwner(companyRoleLike(row), owner)).map((row) => ({ like: companyRoleLike(row), descricao: row.descricao || null })),
    ]
    const blocked = new Map(getUnassignableRoles(catalog, ctx.auth.roles, options.map((item) => item.like)).map((item) => [item.id, item.motivo]))
    return options.map(({ like, descricao }) => ({
        id: like.id,
        nome: like.nome,
        cor: like.cor ?? "cinza",
        descricao,
        permissoes: [...like.permissoes],
        escopos: [...(like.escopos ?? [])],
        bloqueado: blocked.has(like.id),
        motivo: blocked.get(like.id) ?? null,
    }))
}

/** Ids que a empresa pode dar no vínculo: os perfis ATIVOS dela abaixo do dono + o perfil do dono. */
export async function companyRoleOptionIds(ctx: CompanyContext): Promise<Set<string>> {
    await ensureCompanyRoles(ctx.companyId, { userId: ctx.auth.userId, authId: ctx.auth.authId })
    await dbConnect()
    const [rows, owner] = await Promise.all([companyRows(ctx.companyId), ownerRow(ctx)])
    return new Set([
        ...(owner && owner.ativo !== false ? [String(owner._id)] : []),
        ...rows.filter((row) => row.ativo !== false && isBelowOwner(companyRoleLike(row), owner)).map((row) => String(row._id)),
    ])
}
