import { DomainError } from "@/lib/auth/company-route"
import type { CompanyContext } from "@/lib/auth/context"
import { assertCanConfigureMarketing, canConfigureMarketing } from "../../services/access"
import { seesEverything } from "./audience"

/** Administrar os formulários (ZC-96) mostra e decide quem recebe: exige configurar o Marketing sem limite de filial nem de carteira. */
export const canManageLeadAds = async (ctx: CompanyContext): Promise<boolean> => (await canConfigureMarketing(ctx)) && (await seesEverything(ctx))

export async function assertCanManageLeadAds(ctx: CompanyContext): Promise<void> {
    await assertCanConfigureMarketing(ctx)
    if (!(await seesEverything(ctx))) throw new DomainError(403, "Administrar os formulários da Meta exige acesso a todas as filiais e carteiras da empresa", "MARKETING_SCOPE")
}
