import { fail, ok } from "@/lib/api/responses"
import { withCompanyRoute } from "@/lib/auth/company-route"
import { removeProductImage, uploadProductImage } from "@/features/products/services/product-service"

type Params = { id: string }

/** POST /api/{slug}/products/{id}/image — multipart `file` (PNG/JPG/WEBP até 2 MB), salvo no S3. */
export const POST = withCompanyRoute<Params>(
    async ({ req, ctx, params }) => {
        const form = await req.formData().catch(() => null)
        const file = form?.get("file")
        if (!(file instanceof File)) return fail(400, 'Envie a imagem no campo "file"', "MISSING_FILE")
        return ok(await uploadProductImage(ctx, params.id, file))
    },
    { permission: "products.edit" },
)

/** DELETE /api/{slug}/products/{id}/image — remove a imagem do produto. */
export const DELETE = withCompanyRoute<Params>(async ({ ctx, params }) => ok(await removeProductImage(ctx, params.id)), { permission: "products.edit" })
