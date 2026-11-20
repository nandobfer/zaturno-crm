import { dbConnect } from "@/lib/db"
import type { AuthContext } from "@/lib/auth/context"
import { Company } from "@/lib/db/models/Company"
import { canSeeCourse, type Viewer } from "../utils/can-see-course"
import { idOf, toObjectId } from "./shared"

const OBJECT_ID = /^[0-9a-fA-F]{24}$/

/**
 * Quem está vendo o Aprender, para `canSeeCourse`:
 * - Administrador vê todos os cursos;
 * - empresas: só as ATIVAS (as vinculadas, ou todas as ativas quando o perfil não restringe o escopo `empresa`).
 *   Só os ids são lidos (`select`), e só os dos vínculos quando o acesso é por vínculo; o Administrador vê todos
 *   os cursos e nem consulta as empresas (a gravação de posição passa por aqui a cada 10 s por aluno);
 * - perfis: só os ativos (o `AuthContext` já traz apenas cargos ativos). Com "Visualizar como", são os simulados.
 * Resolvido no servidor a cada consulta: liberar ou retirar curso vale na hora, sem sair e entrar.
 */
export async function resolveStudentViewer(auth: AuthContext): Promise<Viewer> {
    await dbConnect()
    const roleIds = auth.roles.map((role) => role.id)
    if (auth.isAdministrator) return { isAdmin: true, roleIds, companyIds: [] }
    const linked = auth.companyAccess === "all" ? null : auth.companyIds.filter((id) => OBJECT_ID.test(id))
    if (linked && linked.length === 0) return { isAdmin: false, roleIds, companyIds: [] }
    const filter = linked ? { _id: { $in: linked.map(toObjectId) }, ativa: true } : { ativa: true }
    const rows = (await Company.find(filter).select("_id").lean()) as unknown as Array<{ _id: unknown }>
    return { isAdmin: false, roleIds, companyIds: rows.map((row) => idOf(row._id)) }
}

export interface CourseAccessRow {
    empresas?: { todas?: boolean; ids?: unknown[] } | null
    perfis?: unknown[]
    excecoes?: Array<{ empresaId?: unknown; perfilId?: unknown }> | null
}

export function viewerCanSee(course: CourseAccessRow, viewer: Viewer): boolean {
    return canSeeCourse(
        {
            empresas: { todas: course.empresas?.todas !== false, ids: (course.empresas?.ids ?? []).map(idOf) },
            perfis: (course.perfis ?? []).map(idOf),
            excecoes: (course.excecoes ?? []).map((item) => ({ empresaId: idOf(item.empresaId), perfilId: idOf(item.perfilId) })),
        },
        viewer,
    )
}
