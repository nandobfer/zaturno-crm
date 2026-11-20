import { ok } from "@/lib/api/responses"
import { parseBody, withCompanyRoute } from "@/lib/auth/company-route"
import { audiencePresetUpdateSchema } from "@/features/audience-presets/schemas"
import { updateAudiencePreset } from "@/features/audience-presets/services/audience-preset-service"

export const runtime = "nodejs"

/** PATCH /api/{slug}/settings/audience-presets/{id} — edita, ativa ou desativa um público pronto. */
export const PATCH = withCompanyRoute<{ id: string }>(
    async ({ req, ctx, params }) => {
        const body = await parseBody(req, audiencePresetUpdateSchema)
        if (!body.ok) return body.response
        return ok(await updateAudiencePreset(ctx, params.id, body.data))
    },
    { permission: "settings.audiences.edit" },
)
