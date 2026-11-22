import { created, ok } from "@/lib/api/responses"
import { parseBody } from "@/lib/auth/company-route"
import { withAuthRoute } from "@/lib/auth/route"
import { assistantSkillInputSchema } from "@/features/assistant/skills"
import { listSkills, saveSkill } from "@/features/assistant/server/skills"

/** GET /api/ai/assistant/skills — skills do assistente. */
export const GET = withAuthRoute(async () => ok(await listSkills()), { permission: "integrations.ai.view" })

/** POST — cria uma skill à mão. */
export const POST = withAuthRoute(
    async ({ req, auth }) => {
        const body = await parseBody(req, assistantSkillInputSchema)
        if (!body.ok) return body.response
        return created(await saveSkill(null, body.data, auth))
    },
    { permission: "integrations.ai.edit" },
)
