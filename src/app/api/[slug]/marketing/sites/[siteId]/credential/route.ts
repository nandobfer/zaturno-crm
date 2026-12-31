import { ok } from "@/lib/api/responses"
import { withCompanyRoute } from "@/lib/auth/company-route"
import { issueCredential, revokeCredential } from "@/features/marketing/sites/services/site-service"

/** POST /api/{slug}/marketing/sites/{siteId}/credential — emite ou troca a credencial; o valor só sai aqui (ZC-94). */
export const POST = withCompanyRoute<{ siteId: string }>(async ({ ctx, params }) => ok(await issueCredential(ctx, params.siteId), { status: 201, headers: { "Cache-Control": "no-store" } }), { permission: "marketing.configure" })

/** DELETE — revoga na hora. */
export const DELETE = withCompanyRoute<{ siteId: string }>(async ({ ctx, params }) => ok(await revokeCredential(ctx, params.siteId)), { permission: "marketing.configure" })
