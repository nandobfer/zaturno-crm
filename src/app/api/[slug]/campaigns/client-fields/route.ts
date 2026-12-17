import { ok } from "@/lib/api/responses"
import { withCompanyRoute } from "@/lib/auth/company-route"
import { listSegmentClientFields } from "@/features/campaigns/services/segment-client-fields"

/** GET /api/{slug}/campaigns/client-fields — campos de lista do cliente para o grupo "Dados do cliente" do segmento (ZC-87). */
export const GET = withCompanyRoute(async ({ ctx }) => ok(await listSegmentClientFields(ctx)), { anyPermission: ["campaigns.edit", "campaigns.view", "settings.audiences.edit"] })
