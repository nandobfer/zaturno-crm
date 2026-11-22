import { z } from "zod"
import { ok } from "@/lib/api/responses"
import { parseBody } from "@/lib/auth/company-route"
import { withAuthRoute } from "@/lib/auth/route"
import { assistantSkillInputSchema } from "@/features/assistant/skills"
import { deleteSkill, saveSkill, setSkillEnabled } from "@/features/assistant/server/skills"

export const PUT = withAuthRoute<{ id: string }>(
    async ({ req, auth, params }) => {
        const body = await parseBody(req, assistantSkillInputSchema)
        if (!body.ok) return body.response
        return ok(await saveSkill(params.id, body.data, auth))
    },
    { permission: "integrations.ai.edit" },
)

/** PATCH — liga/desliga. */
export const PATCH = withAuthRoute<{ id: string }>(
    async ({ req, auth, params }) => {
        const body = await parseBody(req, z.object({ enabled: z.boolean() }))
        if (!body.ok) return body.response
        return ok(await setSkillEnabled(params.id, body.data.enabled, auth))
    },
    { permission: "integrations.ai.edit" },
)

export const DELETE = withAuthRoute<{ id: string }>(
    async ({ auth, params }) => {
        await deleteSkill(params.id, auth)
        return ok({ id: params.id })
    },
    { permission: "integrations.ai.edit" },
)
