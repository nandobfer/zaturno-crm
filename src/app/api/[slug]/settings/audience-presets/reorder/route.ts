import { ok } from "@/lib/api/responses"
import { parseBody, withCompanyRoute } from "@/lib/auth/company-route"
import { audiencePresetReorderSchema } from "@/features/audience-presets/schemas"
import { reorderAudiencePresets } from "@/features/audience-presets/services/audience-preset-service"

export const runtime = "nodejs"

/** PUT /api/{slug}/settings/audience-presets/reorder — nova ordem dos públicos prontos (a ordem da campanha). */
export const PUT = withCompanyRoute(
    async ({ req, ctx }) => {
        const body = await parseBody(req, audiencePresetReorderSchema)
        if (!body.ok) return body.response
        return ok(await reorderAudiencePresets(ctx, body.data.ids))
    },
    { permission: "settings.audiences.edit" },
)
