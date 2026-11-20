import { ok } from "@/lib/api/responses"
import { parseBody } from "@/lib/auth/company-route"
import { withAuthRoute } from "@/lib/auth/route"
import { roleCoursesSchema } from "@/features/learning/schemas/learning.schema"
import { getRoleCourses, setRoleCourses } from "@/features/learning/services/course-access-service"
import { assertCanEditRole } from "@/features/roles/services/role-service"

type Params = { id: string }

/** GET /api/roles/[id]/learning-courses — o grupo Aprender do perfil (cursos e quais ele vê). */
export const GET = withAuthRoute<Params>(async ({ params }) => ok(await getRoleCourses(params.id)), { permission: "roles.view" })

/**
 * PUT — o que mudou no grupo Aprender do perfil (`adicionar`/`remover`). É a mesma informação dos "Perfis com acesso" do curso.
 * Exige `roles.edit` e alcance hierárquico sobre o perfil, como o resto da edição do perfil.
 */
export const PUT = withAuthRoute<Params>(
    async ({ req, params, auth }) => {
        const body = await parseBody(req, roleCoursesSchema)
        if (!body.ok) return body.response
        await assertCanEditRole(params.id, auth)
        return ok(await setRoleCourses(params.id, body.data, auth))
    },
    { permission: "roles.edit" },
)
