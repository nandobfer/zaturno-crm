import { withCompanyRoute } from "@/lib/auth/company-route"
import { dashboardRoute } from "@/features/marketing/dashboard/route"
export const GET = withCompanyRoute<{ id: string }>(dashboardRoute("detail"), { permission: "marketing.view" })
