import { created } from "@/lib/api/responses"
import { parseBody } from "@/lib/auth/company-route"
import { withAuthRoute } from "@/lib/auth/route"
import { assistantSkillInstallSchema } from "@/features/assistant/skills"
import { installSkillFromGithub } from "@/features/assistant/server/skills"

export const runtime = "nodejs"

/** POST /api/ai/assistant/skills/install — instala (ou atualiza) de um repositório público do GitHub. */
export const POST = withAuthRoute(
    async ({ req, auth }) => {
        const body = await parseBody(req, assistantSkillInstallSchema)
        if (!body.ok) return body.response
        return created(await installSkillFromGithub(body.data, auth))
    },
    { permission: "integrations.ai.edit" },
)
