import { ok } from "@/lib/api/responses"
import { withCompanyRoute } from "@/lib/auth/company-route"
import { listProductCategories } from "@/features/campaigns/services/audience-service"

/** GET /api/{slug}/campaigns/product-categories — categorias do cadastro de produtos para as regras de compra (#197). */
export const GET = withCompanyRoute(async ({ ctx }) => ok(await listProductCategories(ctx)), { anyPermission: ["campaigns.edit", "campaigns.view", "settings.audiences.edit"] })
