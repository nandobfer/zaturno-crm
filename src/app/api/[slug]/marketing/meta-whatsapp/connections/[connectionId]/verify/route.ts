import { ok } from "@/lib/api/responses"
import { withCompanyRoute } from "@/lib/auth/company-route"
import { assertTrustedMutation } from "@/lib/http/trusted-mutation"
import { verifyConnection } from "@/features/marketing/conversions/destinations/meta-whatsapp/verification-service"

/** POST …/{connectionId}/verify — confere ativos e permissões na Meta. Não ativa a transmissão. */
export const POST = withCompanyRoute<{ connectionId: string }>(async ({ req, ctx, params }) => {
    assertTrustedMutation(req)
    return ok(await verifyConnection(ctx, params.connectionId))
}, { permission: "marketing.configure" })
