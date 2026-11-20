/**
 * Quem vê o curso (regra do Aprender, exportada para a área dos alunos — #222).
 *
 * - O Administrador vê todos.
 * - Os demais precisam de pelo menos UMA empresa marcada E pelo menos UM perfil ativo marcado.
 * - "Todas as empresas" libera inclusive as cadastradas depois.
 * - `excecoes`: pares (empresa, perfil) bloqueados. O par só conta se a empresa E o perfil estiverem liberados; a pessoa vê
 *   o curso quando existe ao menos UM par (empresa dela × perfil dela) liberado e fora das exceções. Quem é de A e B com o
 *   perfil 4, com exceção (B, 4), ainda vê pela empresa A.
 * - `companyIds`: empresas a que a pessoa tem acesso (as vinculadas, ou todas as ativas quando o perfil
 *   dela não restringe o escopo `empresa`).
 * - `roleIds`: apenas perfis ATIVOS da pessoa (perfil inativo não dá acesso).
 */

export interface AccessException {
    empresaId: string
    perfilId: string
}

export interface CourseAccess {
    empresas: { todas: boolean; ids: ReadonlyArray<string> }
    perfis: ReadonlyArray<string>
    excecoes?: ReadonlyArray<AccessException>
}

export interface Viewer {
    companyIds: ReadonlyArray<string>
    roleIds: ReadonlyArray<string>
    isAdmin: boolean
}

export function canSeeCourse(course: CourseAccess, viewer: Viewer): boolean {
    if (viewer.isAdmin) return true
    const companies = course.empresas.todas ? viewer.companyIds : viewer.companyIds.filter((id) => course.empresas.ids.includes(id))
    const roles = viewer.roleIds.filter((id) => course.perfis.includes(id))
    const blocked = course.excecoes ?? []
    return companies.some((companyId) => roles.some((roleId) => !blocked.some((item) => item.empresaId === companyId && item.perfilId === roleId)))
}
