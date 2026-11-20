import { created, ok } from "@/lib/api/responses"
import { parseBody, withCompanyRoute } from "@/lib/auth/company-route"
import { audiencePresetInputSchema } from "@/features/audience-presets/schemas"
import { createAudiencePreset, listAudiencePresets } from "@/features/audience-presets/services/audience-preset-service"

export const runtime = "nodejs"

/** GET /api/{slug}/settings/audience-presets — públicos prontos da empresa (Configurações › Públicos prontos, #197). */
export const GET = withCompanyRoute(async ({ ctx }) => ok(await listAudiencePresets(ctx)), { permission: "settings.audiences.edit" })

/** POST /api/{slug}/settings/audience-presets — novo público pronto (nome, descrição, ícone e filtros). */
export const POST = withCompanyRoute(
    async ({ req, ctx }) => {
        const body = await parseBody(req, audiencePresetInputSchema)
        if (!body.ok) return body.response
        return created(await createAudiencePreset(ctx, body.data))
    },
    { permission: "settings.audiences.edit" },
)
