import {
    canManageRole,
    canManageUser,
    canReorderRole,
    getUngrantableKeys,
    ordenarPorPosicao,
    toRoleLike,
    WILDCARD,
    type RoleLike,
    type RoleRowLike,
} from "@nandobfer/perfix"
import { Types } from "mongoose"
import { dbConnect } from "@/lib/db"
import { Role } from "@/lib/db/models/Role"
import { RoleHierarchy, carregarOrdem, comPosicao } from "@/lib/db/models/RoleHierarchy"
import { User } from "@/lib/db/models/User"
import { createAuditContext } from "@/lib/db/plugins/audit.plugin"
import { recordAudit } from "@/lib/audit/record"
import { DomainError } from "@/lib/auth/company-route"
import type { AuthContext } from "@/lib/auth/context"
import { getRolesByIds } from "@/lib/auth/access"
import { ADMIN_ROLE_SLUG } from "@/lib/permissions/bootstrap-roles"
import { withPermissionDependencies } from "@/lib/permissions/dependencies"
import { listUsers, updateUser, type AdminUserDto } from "@/features/users/services/user-admin-service"
import { removeRoleFromCourses } from "@/features/learning/services/course-access-service"
import { adminRoleUpdateSchema, roleUpdateSchema, type RoleCreateData, type RoleUpdateData } from "../schemas/role.schema"
import { accentInsensitivePattern } from "@/lib/text/search"
import { slugifyRoleName } from "../utils/slug"
import { hasAssociatedBranch } from "../utils/has-associated-branch"
import { logger } from "@/lib/logger"
import {
    syncGlobalRoleCreated,
    syncGlobalRoleDeleted,
    syncGlobalRoleUpdated,
    type CompanyRoleSyncResult,
} from "@/features/company-roles/services/company-role-sync"

/**
 * Perfis (cargos) — regras de `src/app/api/roles/**` do Smart Desk sobre `@nandobfer/perfix`.
 *
 * - Definições no Mongo (`roles`); hierarquia = lista do singleton `role_hierarchy`.
 * - MEMBROS vivem na atribuição do perfil (`users.atribuicao`), não na coleção `roles`: contagem e
 *   lista saem de `listUsers()` e cada entrada/saída passa por `updateUser` (hierarquia,
 *   escalada e autoalteração já garantidas lá).
 * - Definir perfis segue `canManageRole` (exclusivo de quem tem o coringa; o perfil com coringa
 *   nunca é editável) e a monotonicidade `getUngrantableKeys` (ninguém concede o que não tem).
 * - O Administrador (`admin`) só troca nome, descrição e cor, e não é excluível.
 */

const ENTIDADE = "Perfil"

export interface RoleListQuery {
    search?: string | null
    ativo?: boolean
    page: number
    limit: number
}

type RoleRow = RoleRowLike & {
    _id: unknown
    slug: string
    nome: string
    descricao?: string
    cor?: string
    permissoes: string[]
    escopos?: string[]
    ativo: boolean
    createdBy?: string
    updatedBy?: string
}

interface RoleDoc extends RoleRow {
    _id: Types.ObjectId
    set(path: string, value: unknown): void
    save(): Promise<unknown>
    deleteOne(): Promise<unknown>
    toObject(): RoleRow
}

const roleNotFound = () => new DomainError(404, "Perfil não encontrado", "ROLE_NOT_FOUND")

function assertObjectId(id: string) {
    if (!Types.ObjectId.isValid(id) || !/^[0-9a-fA-F]{24}$/.test(id)) {
        throw new DomainError(400, "ID de perfil inválido", "INVALID_ID")
    }
}

const serialize = <T extends { _id: unknown }>(row: T) => ({ ...row, _id: String(row._id) })

const auditFields = (role: RoleRow) => ({
    nome: role.nome,
    descricao: role.descricao ?? "",
    cor: role.cor,
    permissoes: [...(role.permissoes ?? [])],
    escopos: [...(role.escopos ?? [])],
    ativo: role.ativo,
})

/** Usuários (perfil Mongo + atribuição) indexados por perfil. */
/**
 * Membros por perfil. `byRole`: perfil GLOBAL (o que a aba Membros administra). `inCompanies`: usuários que têm o
 * perfil só como perfil de alguma empresa (ZC-17) — contam para impedir a exclusão de um perfil em uso.
 */
async function membersByRole(): Promise<{ users: AdminUserDto[]; byRole: Map<string, AdminUserDto[]>; inCompanies: Map<string, number> }> {
    const users = await listUsers()
    const byRole = new Map<string, AdminUserDto[]>()
    const inCompanies = new Map<string, number>()
    for (const user of users) {
        for (const cargo of user.cargos) byRole.set(cargo.id, [...(byRole.get(cargo.id) ?? []), user])
        const globais = new Set(user.cargos.map((cargo) => cargo.id))
        const porEmpresa = new Set(user.empresas.flatMap((link) => link.cargos ?? []).filter((id) => !globais.has(id)))
        for (const id of porEmpresa) inCompanies.set(id, (inCompanies.get(id) ?? 0) + 1)
    }
    return { users, byRole, inCompanies }
}

async function loadRole(id: string): Promise<RoleDoc> {
    assertObjectId(id)
    await dbConnect()
    // Só GLOBAIS: perfil da empresa (ZC-26) é da tela da empresa — por aqui, 404.
    const role = (await Role.findOne({ _id: id, companyId: null })) as unknown as RoleDoc | null
    if (!role) throw roleNotFound()
    return role
}

async function roleLikeOf(role: RoleDoc): Promise<RoleLike> {
    const [withPosition] = await comPosicao([role.toObject()])
    return toRoleLike(withPosition!)
}

/** O Administrador só é gerenciável por quem tem o coringa; os demais seguem `canManageRole`. */
async function assertCanManage(role: RoleDoc, auth: AuthContext, message: string) {
    const canManage = role.slug === ADMIN_ROLE_SLUG ? auth.isAdministrator : canManageRole(auth.roles, await roleLikeOf(role))
    if (!canManage) throw new DomainError(403, message, "HIERARCHY")
}

/** O usuário alcança o perfil pela hierarquia (404 se não existe, 403 se está acima do alcance). */
export async function assertCanEditRole(id: string, auth: AuthContext): Promise<void> {
    const role = await loadRole(id)
    await assertCanManage(role, auth, "Você não tem autoridade para editar este perfil")
}

function assertGrantable(auth: AuthContext, keys: readonly string[]) {
    const ungrantable = getUngrantableKeys(auth.effective, keys)
    if (ungrantable.length > 0) {
        throw new DomainError(403, "Não é possível conceder permissões que você não possui", "UNGRANTABLE", ungrantable)
    }
}

function assertNoWildcard(permissoes: readonly string[] | undefined) {
    if (permissoes?.includes(WILDCARD)) {
        throw new DomainError(400, "O acesso total é exclusivo do perfil Administrador", "WILDCARD_RESERVED")
    }
}

/**
 * Lista ordenada pela hierarquia, paginada em memória (coleção de configuração). Quem entra só
 * por `users.view` recebe `{_id, nome, cor, ativo}` — não precisa saber o que cada perfil concede.
 */
export async function listRoles(auth: AuthContext, query: RoleListQuery) {
    const completo = auth.isAdministrator || auth.canAny(["roles.view", "users.edit"])
    await dbConnect()

    const filter: Record<string, unknown> = { companyId: null }
    if (query.ativo !== undefined) filter.ativo = query.ativo
    const pattern = accentInsensitivePattern(query.search)
    if (pattern) {
        filter.$or = [{ nome: { $regex: pattern, $options: "i" } }, { descricao: { $regex: pattern, $options: "i" } }]
    }

    const todos = (await Role.find(filter).lean()) as unknown as RoleRow[]
    const total = todos.length
    const ordenados = ordenarPorPosicao(await comPosicao(todos))
    const skip = query.limit > 0 ? (query.page - 1) * query.limit : 0
    const pagina = query.limit > 0 ? ordenados.slice(skip, skip + query.limit) : ordenados

    // A redução vem DEPOIS de ordenar: `ordenarPorPosicao` precisa da `posicao`.
    let roles: Array<Record<string, unknown>>
    if (completo) {
        const { byRole, inCompanies } = await membersByRole()
        roles = pagina.map((role) => ({
            ...serialize(role),
            usuariosCount: byRole.get(String(role._id))?.length ?? 0,
            usuariosEmpresasCount: inCompanies.get(String(role._id)) ?? 0,
        }))
    } else {
        roles = pagina.map((role) => ({ _id: String(role._id), nome: role.nome, cor: role.cor, ativo: role.ativo }))
    }

    return {
        roles,
        total,
        page: query.page,
        totalPages: query.limit > 0 ? Math.ceil(total / query.limit) : total > 0 ? 1 : 0,
    }
}

export async function getRole(id: string) {
    const role = await loadRole(id)
    const [row] = await comPosicao([role.toObject()])
    const { byRole, inCompanies } = await membersByRole()
    const authIds = [role.createdBy, role.updatedBy].filter((value): value is string => Boolean(value))
    const perfis = authIds.length
        ? ((await User.find({ authId: { $in: authIds } }).lean()) as unknown as Array<{ authId: string; nome: string }>)
        : []
    const nomePor = (authId?: string) => perfis.find((perfil) => perfil.authId === authId)?.nome ?? null
    return {
        ...serialize(row!),
        usuariosCount: byRole.get(id)?.length ?? 0,
        usuariosEmpresasCount: inCompanies.get(id) ?? 0,
        createdByNome: nomePor(role.createdBy),
        updatedByNome: nomePor(role.updatedBy),
    }
}

export async function createRole(input: RoleCreateData, auth: AuthContext) {
    // Dependências entre permissões: a dependente marcada traz os requisitos junto.
    const data: RoleCreateData = { ...input, permissoes: withPermissionDependencies(input.permissoes) }
    const slug = slugifyRoleName(data.nome)
    if (!slug) throw new DomainError(400, "Nome inválido: não foi possível gerar um identificador", "INVALID_NAME")
    if (slug === ADMIN_ROLE_SLUG) throw new DomainError(409, "O perfil Administrador é reservado", "ADMIN_RESERVED")
    assertNoWildcard(data.permissoes)
    // MONOTONICIDADE: ninguém cria um perfil que concede o que ele próprio não tem.
    assertGrantable(auth, data.permissoes)
    if (!canManageRole(auth.roles, { permissoes: data.permissoes })) {
        throw new DomainError(403, "Você não tem autoridade para definir perfis", "HIERARCHY")
    }

    await dbConnect()
    if (await Role.findOne({ slug, companyId: null }).lean()) throw new DomainError(409, `Já existe um perfil com o nome "${data.nome}"`, "ROLE_EXISTS")

    const role = new Role({ ...data, descricao: data.descricao || "", slug }) as unknown as RoleDoc
    role.set("_auditContext", createAuditContext(auth.authId))
    try {
        await role.save()
    } catch (error) {
        if (error && typeof error === "object" && "code" in error && error.code === 11000) {
            throw new DomainError(409, "Já existe um perfil com esse nome", "ROLE_EXISTS")
        }
        throw error
    }

    // Perfil novo entra no PÉ da hierarquia; se a lista falhar, desfaz a criação.
    try {
        await RoleHierarchy.updateOne({}, { $push: { ordem: role._id }, _auditContext: createAuditContext(auth.authId) }, { upsert: true })
    } catch (error) {
        await role.deleteOne()
        throw error
    }

    await recordAudit({
        userId: auth.userId,
        authId: auth.authId,
        entidade: ENTIDADE,
        entidadeId: String(role._id),
        acao: "CRIAR",
        depois: { slug: role.slug, ...auditFields(role) },
    })
    // ZC-26: global novo abaixo do perfil do dono vira perfil (sincronizado) nas empresas.
    return { ...serialize(role.toObject()), ...(await companySync(() => syncGlobalRoleCreated(String(role._id), auth), String(role._id))) }
}

/**
 * Sincronização dos perfis da empresa (ZC-26) depois da gravação global: a gravação global já valeu, então a falha
 * não desfaz nada — volta em `sincronizacao.falhas` (a tela avisa) e o detalhe vai para o log.
 */
async function companySync(run: () => Promise<CompanyRoleSyncResult>, roleId: string): Promise<{ sincronizacao?: { falhas: number } }> {
    try {
        const result = await run()
        return result.falhas > 0 ? { sincronizacao: { falhas: result.falhas } } : {}
    } catch (err) {
        logger.error({ err, roleId }, "[roles] Falha ao sincronizar os perfis das empresas com o global")
        return { sincronizacao: { falhas: 1 } }
    }
}

export async function updateRole(id: string, body: unknown, auth: AuthContext) {
    const role = await loadRole(id)
    const isAdminRole = role.slug === ADMIN_ROLE_SLUG
    await assertCanManage(role, auth, "Você não tem autoridade para editar este perfil")

    const parsed = (isAdminRole ? adminRoleUpdateSchema : roleUpdateSchema).safeParse(body)
    if (!parsed.success) throw new DomainError(400, "Dados inválidos", "VALIDATION_ERROR", parsed.error.issues)
    const data = parsed.data as RoleUpdateData
    if (data.permissoes) data.permissoes = withPermissionDependencies(data.permissoes)

    assertNoWildcard(data.permissoes)
    if (data.permissoes) {
        // O formulário envia a composição COMPLETA; monotonicidade vale só para o que foi
        // acrescentado — preservar ou remover chave existente não eleva privilégio.
        const atuais = new Set(role.permissoes ?? [])
        assertGrantable(auth, data.permissoes.filter((key) => !atuais.has(key)))
    }

    const antes = auditFields(role)
    // `slug` não está no schema, então não chega aqui nem por engano.
    Object.assign(role, data)
    role.set("_auditContext", createAuditContext(auth.authId))
    await role.save()

    await recordAudit({
        userId: auth.userId,
        authId: auth.authId,
        entidade: ENTIDADE,
        entidadeId: id,
        acao: "ATUALIZAR",
        antes,
        depois: auditFields(role),
    })
    // ZC-26: clones ainda sincronizados seguem o global.
    return { ...serialize(role.toObject()), ...(await companySync(() => syncGlobalRoleUpdated(id, auth), id)) }
}

export async function deleteRole(id: string, auth: AuthContext) {
    const role = await loadRole(id)
    if (role.slug === ADMIN_ROLE_SLUG) throw new DomainError(403, "O perfil Administrador não pode ser excluído", "ADMIN_PROTECTED")
    await assertCanManage(role, auth, "Você não tem autoridade para excluir este perfil")

    const { byRole, inCompanies } = await membersByRole()
    const membros = (byRole.get(id)?.length ?? 0) + (inCompanies.get(id) ?? 0)
    if (membros > 0) {
        throw new DomainError(409, "Não é possível excluir perfil com membros", "ROLE_HAS_MEMBERS", `${membros} usuário(s) associado(s)`)
    }

    const anterior = await carregarOrdem()
    await RoleHierarchy.updateOne({}, { $pull: { ordem: role._id }, _auditContext: createAuditContext(auth.authId) }, { upsert: true })
    try {
        await role.deleteOne()
    } catch (error) {
        await RoleHierarchy.updateOne({}, { $set: { ordem: anterior }, _auditContext: createAuditContext(auth.authId) })
        throw error
    }

    // O perfil excluído sai da lista de perfis de todos os cursos do Aprender.
    await removeRoleFromCourses(id, auth)

    await recordAudit({
        userId: auth.userId,
        authId: auth.authId,
        entidade: ENTIDADE,
        entidadeId: id,
        acao: "EXCLUIR",
        antes: { slug: role.slug, ...auditFields(role) },
    })
    // ZC-26: clones sincronizados se destacam (passam a ser só da empresa).
    return { id, ...(await companySync(() => syncGlobalRoleDeleted(id, auth), id)) }
}

/**
 * Reordena por SPLICE (Smart Desk): os ids enviados reocupam, na nova ordem, os índices que já
 * ocupavam na lista mestra. Todo slot alterado (dos dois lados) precisa estar no alcance.
 */
export async function reorderRoles(pedida: string[], auth: AuthContext) {
    if (new Set(pedida).size !== pedida.length) throw new DomainError(400, "A ordem tem perfis repetidos", "DUPLICATED")
    await dbConnect()

    const rows = (await Role.find({ _id: { $in: pedida }, companyId: null }).lean()) as unknown as RoleRow[]
    const byId = new Map(rows.map((row) => [String(row._id), row]))
    const ausentes = pedida.filter((id) => !byId.has(id))
    if (ausentes.length > 0) throw new DomainError(400, "Um ou mais perfis não foram encontrados", "ROLE_NOT_FOUND", ausentes)

    const indiceCoringa = pedida.findIndex((id) => byId.get(id)?.permissoes?.includes(WILDCARD))
    if (indiceCoringa > 0) throw new DomainError(409, "O perfil Administrador não pode sair do topo da hierarquia", "ADMIN_TOP")

    const atual = await carregarOrdem()
    const slots = atual.map((id, index) => ({ id, index })).filter(({ id }) => pedida.includes(id)).map(({ index }) => index)
    const proxima = [...atual]
    pedida.forEach((id, i) => {
        if (i < slots.length) proxima[slots[i]!] = id
        else proxima.push(id)
    })

    const alterados = new Set<string>()
    for (let index = 0; index < Math.max(atual.length, proxima.length); index += 1) {
        if (atual[index] === proxima[index]) continue
        if (atual[index]) alterados.add(atual[index]!)
        if (proxima[index]) alterados.add(proxima[index]!)
    }

    // Fail-closed: slot alterado cujo perfil não foi carregado conta como fora do alcance.
    const foraDoAlcance = [...alterados].filter((id) => {
        const row = byId.get(id)
        if (!row) return true
        return !canReorderRole(auth.roles, { permissoes: row.permissoes ?? [] })
    })
    if (foraDoAlcance.length > 0) {
        throw new DomainError(403, "Você não pode reordenar perfis fora do seu alcance", "HIERARCHY", foraDoAlcance)
    }

    if (proxima.join(",") === atual.join(",")) return { alterados: 0 }

    await RoleHierarchy.updateOne({}, { $set: { ordem: proxima }, _auditContext: createAuditContext(auth.authId) }, { upsert: true })
    await recordAudit({
        userId: auth.userId,
        authId: auth.authId,
        entidade: ENTIDADE,
        entidadeId: "hierarquia",
        acao: "ATUALIZAR",
        antes: { ordem: atual },
        depois: { ordem: proxima },
    })
    return { alterados: pedida.length }
}

/**
 * Define a lista COMPLETA de membros (não é delta). Valida tudo antes de escrever — cada
 * entrada/saída é uma escrita na atribuição, sem transação para desfazer no meio.
 */
export async function setRoleMembers(id: string, membros: string[], auth: AuthContext) {
    if (!auth.can("users.edit")) {
        throw new DomainError(403, "Alterar membros exige permissão de edição de usuários", "FORBIDDEN")
    }
    const role = await loadRole(id)
    await assertCanManage(role, auth, "Você não tem autoridade para alterar os membros deste perfil")

    const alvo = [...new Set(membros)]
    const { users, byRole } = await membersByRole()
    const usersById = new Map(users.map((user) => [user.id, user]))
    const atuais = byRole.get(id) ?? []
    const atuaisIds = new Set(atuais.map((user) => user.id))
    const entrantesIds = alvo.filter((userId) => !atuaisIds.has(userId))
    const saintes = atuais.filter((user) => !alvo.includes(user.id))

    if (role.ativo === false && entrantesIds.length > 0) {
        throw new DomainError(409, "Não é possível adicionar membros a um perfil inativo", "ROLE_INACTIVE")
    }
    if (entrantesIds.includes(auth.userId) || saintes.some((user) => user.id === auth.userId)) {
        throw new DomainError(403, "Você não pode adicionar ou remover a si próprio de um perfil", "SELF_CHANGE")
    }
    const ausentes = entrantesIds.filter((userId) => !usersById.has(userId))
    if (ausentes.length > 0) throw new DomainError(400, "Um ou mais usuários não foram encontrados", "USER_NOT_FOUND", ausentes)
    const entrantes = entrantesIds.map((userId) => usersById.get(userId)!)

    if (entrantes.length > 0) assertGrantable(auth, role.permissoes ?? [])

    // Hierarquia sobre cada usuário tocado; perfil não resolvido bloqueia (fail-closed).
    const envolvidos = [...entrantes, ...saintes]
    // Perfis globais e por empresa (ZC-17): ninguém mexe em quem tem, em alguma empresa, um perfil acima.
    const perfisDe = (user: AdminUserDto) => [...new Set([...user.cargos.map((cargo) => cargo.id), ...user.empresas.flatMap((link) => link.cargos ?? [])])]
    const loaded = new Map<string, RoleLike>((await getRolesByIds(envolvidos.flatMap(perfisDe))).map((r) => [r.id, r]))
    const foraDoAlcance = envolvidos.filter((user) => {
        const globais = user.cargos.map((cargo) => loaded.get(cargo.id))
        if (globais.some((cargo) => !cargo)) return true
        const cargos = perfisDe(user).map((id) => loaded.get(id)).filter((cargo): cargo is RoleLike => Boolean(cargo))
        return !canManageUser(auth.roles, cargos.filter((cargo) => cargo.ativo !== false))
    })
    if (foraDoAlcance.length > 0) {
        throw new DomainError(403, "Você não pode alterar perfis de usuários acima do seu", "HIERARCHY", foraDoAlcance.map((user) => user.nome))
    }

    if ((role.escopos ?? []).includes("filial")) {
        const semFilial = entrantes.filter((user) => !hasAssociatedBranch(user))
        if (semFilial.length > 0) {
            throw new DomainError(
                409,
                "Este perfil restringe acesso por filial e alguns usuários não têm filial associada em todas as empresas",
                "MISSING_BRANCH",
                semFilial.map((user) => user.nome),
            )
        }
    }

    for (const user of entrantes) {
        await updateUser(user.id, { cargos: [...user.cargos.map((cargo) => cargo.id), id] }, auth)
    }
    for (const user of saintes) {
        await updateUser(user.id, { cargos: user.cargos.map((cargo) => cargo.id).filter((cargoId) => cargoId !== id) }, auth)
    }

    await recordAudit({
        userId: auth.userId,
        authId: auth.authId,
        entidade: ENTIDADE,
        entidadeId: id,
        acao: "ATUALIZAR",
        antes: { membros: [...atuaisIds] },
        depois: { membros: alvo },
    })
    return { adicionados: entrantes.length, removidos: saintes.length, total: alvo.length }
}
