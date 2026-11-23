import type { Types } from "mongoose"
import { dbConnect } from "@/lib/db"
import { Company } from "@/lib/db/models/Company"
import { LearningCourse } from "@/lib/db/models/LearningCourse"
import { Role } from "@/lib/db/models/Role"
import { recordAudit } from "@/lib/audit/record"
import { DomainError } from "@/lib/auth/company-route"
import { ADMIN_ROLE_SLUG } from "@/lib/permissions/bootstrap-roles"
import type { CourseAccessChange } from "../schemas/learning.schema"
import type { AccessOptionsDto, CourseDetailDto, RoleCoursesDto } from "../types"
import { getCourse, loadCourseDoc } from "./course-service"
import { assertObjectId, audit, idOf, publishLearningEvent, toObjectId, type Actor } from "./shared"

/** Empresas em que o perfil está bloqueado num curso (para a auditoria antes de a exceção ser apagada). */
function blockedCompaniesOf(list: Array<{ empresaId?: unknown; perfilId?: unknown }> | null | undefined, roleId: string): string[] {
    return exceptionsOf(list)
        .filter((item) => item.perfilId === roleId)
        .map((item) => item.empresaId)
}

function exceptionsOf(list: Array<{ empresaId?: unknown; perfilId?: unknown }> | null | undefined) {
    return (list ?? []).map((item) => ({ empresaId: idOf(item.empresaId), perfilId: idOf(item.perfilId) }))
}

export async function getAccessOptions(): Promise<AccessOptionsDto> {
    await dbConnect()
    const [companies, roles] = await Promise.all([
        Company.find({}, { nome: 1, ativa: 1 }).sort({ nome: 1 }).lean() as unknown as Promise<Array<{ _id: unknown; nome: string; ativa?: boolean }>>,
        Role.find({ companyId: null }, { nome: 1, cor: 1, ativo: 1, slug: 1 }).sort({ nome: 1 }).lean() as unknown as Promise<Array<{ _id: unknown; nome: string; cor?: string; ativo?: boolean; slug: string }>>,
    ])
    return {
        companies: companies.map((company) => ({ id: idOf(company._id), nome: company.nome, ativa: company.ativa !== false })),
        roles: roles.map((role) => ({ id: idOf(role._id), nome: role.nome, cor: role.cor ?? "cinza", ativo: role.ativo !== false, isAdmin: role.slug === ADMIN_ROLE_SLUG })),
    }
}

async function assertNotAdminRole(roleId: string) {
    const role = (await Role.findById(roleId, { slug: 1 }).lean()) as { slug: string } | null
    if (!role) throw new DomainError(404, "Perfil não encontrado", "ROLE_NOT_FOUND")
    if (role.slug === ADMIN_ROLE_SLUG) throw new DomainError(422, "O Administrador vê todos os cursos.", "ADMIN_ALWAYS")
}

/**
 * Uma marcação do acesso do curso (grava na hora). "Todas as empresas" libera também as cadastradas depois;
 * ao desmarcar, todas as empresas atuais ficam marcadas uma a uma. "Todos os perfis" (`tipo: "perfis"`) marca os
 * perfis ativos de uma vez ou desmarca todos.
 *
 * Exceções (`tipo: "combinacao"`): bloqueiam UM perfil numa empresa em que o curso está liberado para os dois. Só existem
 * enquanto a empresa e o perfil estão liberados: tirar um perfil, uma empresa ou "Todos os perfis" apaga as exceções
 * deles. Ligar ou desligar "Todas as empresas" e "Marcar todos os perfis" não mexem nelas.
 *
 * A gravação é ATÔMICA (`$addToSet`/`$pull` só no item tocado): várias marcações disparadas em paralelo, ou uma
 * edição concorrente pela tela Perfis, não se sobrescrevem.
 */
export async function setCourseAccess(slug: string, change: CourseAccessChange, actor: Actor): Promise<CourseDetailDto> {
    const doc = await loadCourseDoc(slug)
    const filter = { _id: doc._id }
    const antes = { empresas: { todas: doc.empresas?.todas !== false, ids: (doc.empresas?.ids ?? []).map(idOf) }, perfis: (doc.perfis ?? []).map(idOf), excecoes: exceptionsOf(doc.excecoes) }
    const touch = { updatedBy: actor.authId }

    if (change.tipo === "todas") {
        if (change.marcado) {
            await LearningCourse.updateOne(filter, { $set: { empresas: { todas: true, ids: [] }, ...touch } })
        } else {
            // Só vira "uma a uma" se ainda estiver em "todas" (repetir o gesto não refaz a lista).
            const all = (await Company.find({}, { _id: 1 }).lean()) as unknown as Array<{ _id: Types.ObjectId }>
            await LearningCourse.updateOne({ ...filter, "empresas.todas": { $ne: false } }, { $set: { "empresas.todas": false, "empresas.ids": all.map((company) => company._id), ...touch } })
        }
    } else if (change.tipo === "empresa") {
        if (!(await Company.exists({ _id: change.id }))) throw new DomainError(404, "Empresa não encontrada", "COMPANY_NOT_FOUND")
        const companyId = toObjectId(change.id)
        // Tirar a empresa tira junto as exceções dela.
        const update = change.marcado ? { $addToSet: { "empresas.ids": companyId } } : { $pull: { "empresas.ids": companyId, excecoes: { empresaId: companyId } } }
        // O filtro exige o modo "uma a uma": com "Todas as empresas" ligada nada muda (409).
        const result = await LearningCourse.updateOne({ ...filter, "empresas.todas": false }, { ...update, $set: touch })
        if (!result.matchedCount) throw new DomainError(409, "Desmarque \"Todas as empresas\" para escolher as empresas.", "ALL_COMPANIES_ON")
    } else if (change.tipo === "perfis") {
        // Todos de uma vez, atomicamente: marcar vale para os perfis ativos (fora o Administrador, que sempre vê); desmarcar tira todos.
        const roles = (await Role.find({ companyId: null }, { ativo: 1, slug: 1 }).lean()) as unknown as Array<{ _id: Types.ObjectId; ativo?: boolean; slug: string }>
        const others = roles.filter((role) => role.slug !== ADMIN_ROLE_SLUG)
        if (change.marcado) {
            const ids = others.filter((role) => role.ativo !== false).map((role) => role._id)
            if (ids.length) await LearningCourse.updateOne(filter, { $addToSet: { perfis: { $each: ids } }, $set: touch })
        } else {
            const ids = others.map((role) => role._id)
            await LearningCourse.updateOne(filter, { $pull: { perfis: { $in: ids }, excecoes: { perfilId: { $in: ids } } }, $set: touch })
        }
    } else if (change.tipo === "combinacao") {
        await assertNotAdminRole(change.perfilId)
        if (!(await Company.exists({ _id: change.empresaId }))) throw new DomainError(404, "Empresa não encontrada", "COMPANY_NOT_FOUND")
        // A ordem dos campos é sempre a mesma: o `$addToSet` de subdocumento compara o documento inteiro.
        const pair = { empresaId: toObjectId(change.empresaId), perfilId: toObjectId(change.perfilId) }
        if (change.marcado) {
            await LearningCourse.updateOne(filter, { $pull: { excecoes: pair }, $set: touch })
        } else {
            // Bloquear só faz sentido com a empresa E o perfil liberados (um único `updateOne`, sem leitura antes).
            const released = { ...filter, perfis: pair.perfilId, $or: [{ "empresas.todas": { $ne: false } }, { "empresas.ids": pair.empresaId }] }
            const result = await LearningCourse.updateOne(released, { $addToSet: { excecoes: pair }, $set: touch })
            if (!result.matchedCount) throw new DomainError(409, "Libere a empresa e o perfil antes de escolher esta combinação.", "PAIR_NOT_RELEASED")
        }
    } else {
        await assertNotAdminRole(change.id)
        const roleId = toObjectId(change.id)
        // Tirar o perfil tira junto as exceções dele.
        const update = change.marcado ? { $addToSet: { perfis: roleId } } : { $pull: { perfis: roleId, excecoes: { perfilId: roleId } } }
        await LearningCourse.updateOne(filter, { ...update, $set: touch })
    }

    const saved = await getCourse(doc.slug)
    // Exceções que sumiram por esta mudança (tirar perfil, empresa ou todos os perfis): destacadas, não só deduzidas do antes/depois.
    const kept = new Set(saved.excecoes.map((item) => `${item.empresaId}:${item.perfilId}`))
    const excecoesRemovidas = antes.excecoes.filter((item) => !kept.has(`${item.empresaId}:${item.perfilId}`))
    await audit(actor, "CursoAprender", idOf(doc._id), "ATUALIZAR", antes, { empresas: saved.empresas, perfis: saved.perfis, excecoes: saved.excecoes, ...(excecoesRemovidas.length ? { excecoesRemovidas } : {}) })
    await publishLearningEvent({ tipo: "acesso", cursoId: idOf(doc._id) })
    return saved
}

export async function getRoleCourses(roleId: string): Promise<RoleCoursesDto> {
    assertObjectId(roleId)
    await dbConnect()
    const rows = (await LearningCourse.find({}, { titulo: 1, status: 1, perfis: 1, excecoes: 1 }).sort({ ordem: 1, createdAt: 1 }).lean()) as unknown as Array<{
        _id: unknown
        titulo: string
        status: "rascunho" | "publicado" | "arquivado"
        perfis?: unknown[]
        excecoes?: Array<{ empresaId?: unknown; perfilId?: unknown }> | null
    }>
    // "Exceto em": as empresas em que ESTE perfil está bloqueado em cada curso.
    const blocked = new Map(rows.map((row) => [idOf(row._id), exceptionsOf(row.excecoes).filter((item) => item.perfilId === roleId).map((item) => item.empresaId)]))
    const companyIds = [...new Set([...blocked.values()].flat())]
    const companies = companyIds.length ? ((await Company.find({ _id: { $in: companyIds.map(toObjectId) } }, { nome: 1 }).lean()) as unknown as Array<{ _id: unknown; nome: string }>) : []
    const names = new Map(companies.map((company) => [idOf(company._id), company.nome]))
    return {
        cursos: rows.map((row) => ({
            id: idOf(row._id),
            titulo: row.titulo,
            status: row.status,
            marcado: (row.perfis ?? []).some((id) => idOf(id) === roleId),
            excecoes: (blocked.get(idOf(row._id)) ?? []).map((id) => names.get(id)).filter((nome): nome is string => Boolean(nome)),
        })),
    }
}

export interface RoleCoursesResult {
    adicionados: string[]
    removidos: string[]
}

/**
 * O grupo Aprender do perfil: a mesma lista `perfis` do curso, vista pelo outro lado. Recebe só o que o formulário
 * mudou (`adicionar`/`remover`) e aplica por curso, de forma atômica: o que outra pessoa mudou no meio tempo fica.
 */
export async function setRoleCourses(roleId: string, change: { adicionar: string[]; remover: string[] }, actor: Actor): Promise<RoleCoursesResult> {
    assertObjectId(roleId)
    await dbConnect()
    await assertNotAdminRole(roleId)
    const rows = (await LearningCourse.find({}, { titulo: 1, perfis: 1, excecoes: 1 }).lean()) as unknown as Array<{ _id: unknown; titulo: string; perfis?: unknown[]; excecoes?: Array<{ empresaId?: unknown; perfilId?: unknown }> | null }>
    const has = (row: (typeof rows)[number]) => (row.perfis ?? []).some((value) => idOf(value) === roleId)
    const adicionados = rows.filter((row) => change.adicionar.includes(idOf(row._id)) && !has(row)).map((row) => idOf(row._id))
    const removidos = rows.filter((row) => change.remover.includes(idOf(row._id)) && has(row)).map((row) => idOf(row._id))
    if (adicionados.length) await LearningCourse.updateMany({ _id: { $in: adicionados.map(toObjectId) } }, { $addToSet: { perfis: toObjectId(roleId) }, $set: { updatedBy: actor.authId } })
    if (removidos.length) await LearningCourse.updateMany({ _id: { $in: removidos.map(toObjectId) } }, { $pull: { perfis: toObjectId(roleId), excecoes: { perfilId: toObjectId(roleId) } }, $set: { updatedBy: actor.authId } })

    const titulo = new Map(rows.map((row) => [idOf(row._id), row.titulo]))
    for (const id of adicionados) await audit(actor, "CursoAprender", id, "ATUALIZAR", { perfilComAcesso: false }, { perfilComAcesso: true, perfilId: roleId })
    for (const id of removidos) {
        // Tirar o curso do perfil apaga o bloqueio dele em empresas: fica registrado quais eram.
        const bloqueadas = blockedCompaniesOf(rows.find((row) => idOf(row._id) === id)?.excecoes, roleId)
        await audit(actor, "CursoAprender", id, "ATUALIZAR", { perfilComAcesso: true, ...(bloqueadas.length ? { excecoes: bloqueadas } : {}) }, { perfilComAcesso: false, perfilId: roleId, ...(bloqueadas.length ? { excecoesRemovidas: bloqueadas } : {}) })
    }
    if (adicionados.length || removidos.length) {
        await recordAudit({
            userId: actor.userId,
            authId: actor.authId,
            entidade: "Perfil",
            entidadeId: roleId,
            acao: "ATUALIZAR",
            antes: { cursos: removidos.map((id) => titulo.get(id) ?? id) },
            depois: { cursosAdicionados: adicionados.map((id) => titulo.get(id) ?? id), cursosRemovidos: removidos.map((id) => titulo.get(id) ?? id) },
        })
        await publishLearningEvent({ tipo: "acesso" })
    }
    return { adicionados, removidos }
}

/** Ao excluir um perfil, ele sai da lista de perfis de todos os cursos. */
export async function removeRoleFromCourses(roleId: string, actor: Actor): Promise<number> {
    assertObjectId(roleId)
    await dbConnect()
    const rows = (await LearningCourse.find({ $or: [{ perfis: toObjectId(roleId) }, { "excecoes.perfilId": toObjectId(roleId) }] }, { _id: 1, excecoes: 1 }).lean()) as unknown as Array<{ _id: Types.ObjectId; excecoes?: Array<{ empresaId?: unknown; perfilId?: unknown }> | null }>
    if (rows.length === 0) return 0
    await LearningCourse.updateMany({ _id: { $in: rows.map((row) => row._id) } }, { $pull: { perfis: toObjectId(roleId), excecoes: { perfilId: toObjectId(roleId) } } })
    for (const row of rows) {
        const bloqueadas = blockedCompaniesOf(row.excecoes, roleId)
        await audit(actor, "CursoAprender", idOf(row._id), "ATUALIZAR", { perfilComAcesso: true, perfilId: roleId, ...(bloqueadas.length ? { excecoes: bloqueadas } : {}) }, { perfilComAcesso: false, motivo: "Perfil excluído", ...(bloqueadas.length ? { excecoesRemovidas: bloqueadas } : {}) })
    }
    await publishLearningEvent({ tipo: "acesso" })
    return rows.length
}
