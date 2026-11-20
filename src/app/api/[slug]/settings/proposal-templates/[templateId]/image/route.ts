import { fail, ok } from "@/lib/api/responses"
import { withCompanyRoute } from "@/lib/auth/company-route"
import { removeProposalTemplateImage, uploadProposalTemplateImage } from "@/features/proposals/services/proposal-template-service"

type Params = { templateId: string }

/** POST /api/{slug}/settings/proposal-templates/{templateId}/image — multipart `file` (PNG/JPG até 2 MB). */
export const POST = withCompanyRoute<Params>(
    async ({ req, ctx, params }) => {
        const form = await req.formData().catch(() => null)
        const file = form?.get("file")
        if (!(file instanceof File)) return fail(400, 'Envie a imagem no campo "file"', "MISSING_FILE")
        return ok(await uploadProposalTemplateImage(ctx, params.templateId, file))
    },
    { permission: "settings.sales.edit" },
)

/** DELETE — remove a imagem do topo do modelo. */
export const DELETE = withCompanyRoute<Params>(async ({ ctx, params }) => ok(await removeProposalTemplateImage(ctx, params.templateId)), { permission: "settings.sales.edit" })
