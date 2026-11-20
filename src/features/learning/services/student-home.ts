import { buildCompanyContext, type AuthContext } from "@/lib/auth/context"
import { findActiveCompanyBySlug } from "@/lib/auth/server"
import type { ScreenHelpDto, StudentHomeDto, StudentLessonRefDto } from "../student-types"
import { screenByHref } from "../utils/help-origin"
import { homeStats, pickContinue, pickStartHere, toLessonRef, type CourseLike, type LessonWithTitles } from "../utils/student-progress"
import { loadVisibleCatalog, type LoadedCatalog } from "./student-catalog"

/** Início do Aprender: continuar ou comece por aqui, números e a ajuda da tela de origem. */

export interface HomeQuery {
    /** Slug da empresa de onde a pessoa veio. */
    empresa?: string | null
    /** Rota do CRM sem o slug (`/funil`) da tela de origem. */
    tela?: string | null
}

function asCourses(catalog: LoadedCatalog): Array<CourseLike<LessonWithTitles>> {
    return catalog.courses.map(({ dto }) => ({ id: dto.id, boasVindas: dto.boasVindas, aulas: dto.aulas }))
}

/**
 * Ajuda da tela de origem. Empresa inexistente, inativa ou sem acesso é ignorada em silêncio (`null`), igual
 * à 404 genérica do restante do sistema: nunca revela se a empresa existe. Só entram aulas dos cursos liberados.
 */
export async function resolveScreenHelp(auth: AuthContext, catalog: LoadedCatalog, query: HomeQuery): Promise<ScreenHelpDto | null> {
    if (!query.empresa) return null
    const company = await findActiveCompanyBySlug(query.empresa)
    if (!company || !buildCompanyContext(auth, company)) return null
    const screen = screenByHref(query.tela)
    const aulas: StudentLessonRefDto[] = screen
        ? catalog.courses.flatMap(({ dto }) =>
              dto.aulas
                  .filter((aula) => aula.telas.includes(screen.href))
                  .map((aula) => toLessonRef(aula)),
          )
        : []
    return { empresa: { slug: company.slug, nome: company.nome }, telaLabel: screen?.label ?? null, aulas }
}

export async function getStudentHome(auth: AuthContext, query: HomeQuery): Promise<StudentHomeDto> {
    const catalog = await loadVisibleCatalog(auth)
    const courses = asCourses(catalog)
    return {
        continuar: pickContinue(courses),
        comeceAqui: pickStartHere(courses),
        numeros: homeStats(courses),
        ajuda: await resolveScreenHelp(auth, catalog, query),
        semCursos: catalog.courses.length === 0,
    }
}
