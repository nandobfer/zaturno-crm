import { ok } from "@/lib/api/responses"
import { withCompanyRoute } from "@/lib/auth/company-route"
import { companyUserOptions } from "@/features/company-users/services/company-user-service"

/** GET /api/{slug}/users/options — perfis que a empresa pode dar e as regionais e filiais dela (`company.users.edit`). */
export const GET = withCompanyRoute(async ({ ctx }) => ok(await companyUserOptions(ctx)), { permission: "company.users.edit" })
