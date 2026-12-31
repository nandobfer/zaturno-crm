import { ok } from "@/lib/api/responses"
import { withCompanyRoute } from "@/lib/auth/company-route"
import { eraseContactMarketing, getContactPrivacy } from "@/features/marketing/services/privacy-service"

/** GET /api/{slug}/contacts/{contactId}/marketing/privacy — dados publicitários guardados do contato. */
export const GET = withCompanyRoute<{ contactId: string }>(async ({ ctx, params }) => ok(await getContactPrivacy(ctx, params.contactId)), { permission: "marketing.privacy" })

/** DELETE — elimina os dados publicitários do contato (irreversível); o histórico comercial fica. */
export const DELETE = withCompanyRoute<{ contactId: string }>(async ({ ctx, params }) => ok(await eraseContactMarketing(ctx, params.contactId)), { permission: "marketing.privacy" })
