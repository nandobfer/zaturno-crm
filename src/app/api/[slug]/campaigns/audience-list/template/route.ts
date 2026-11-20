import { withCompanyRoute } from "@/lib/auth/company-route"
import { spreadsheetResponse } from "@/features/spreadsheet-import/server"
import { audienceListTemplate } from "@/features/campaigns/services/audience-list-service"

export const runtime = "nodejs"

/** GET /api/{slug}/campaigns/audience-list/template — modelo da lista de clientes (CNPJ/CPF). */
export const GET = withCompanyRoute(async () => spreadsheetResponse(audienceListTemplate(), "modelo-lista-clientes-campanha.xlsx"), { permission: "campaigns.edit" })
