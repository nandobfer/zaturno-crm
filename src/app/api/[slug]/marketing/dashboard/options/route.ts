import { withCompanyRoute } from "@/lib/auth/company-route"
import { dashboardRoute } from "@/features/marketing/dashboard/route"
export const GET = withCompanyRoute<Record<string, string>>(dashboardRoute("dashboard/options"), { permission: "marketing.view" })
