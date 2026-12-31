import { Types } from "mongoose"
import { DomainError } from "@/lib/auth/company-route"
import type { CompanyContext } from "@/lib/auth/context"
import { AuthorizationError } from "@/lib/auth/errors"
import { dbConnect } from "@/lib/db"
import { MarketingForm, type IMarketingForm } from "@/lib/db/models/MarketingForm"
import { MarketingSite, type IMarketingSite } from "@/lib/db/models/MarketingSite"
import { MarketingSubmission, type IMarketingSubmission } from "@/lib/db/models/MarketingSubmission"
import type { PermissionKey } from "@/lib/permissions/catalog"

/** Leitura por filial: formulários e recebimentos de outras filiais não aparecem nem nas contagens (ZC-94). */
export async function siteScopeFilter(ctx: CompanyContext): Promise<Record<string, unknown>> {
    return ctx.scopedFilter(ctx.can("marketing.view") ? "marketing.view" : "marketing.configure", { filial: "filialId" })
}

export function assertAll(ctx: CompanyContext, ...keys: PermissionKey[]): void {
    if (!keys.every((key) => ctx.can(key))) throw new AuthorizationError(403)
}

export async function findSite(ctx: CompanyContext, siteId: string): Promise<IMarketingSite> {
    await dbConnect()
    const site = Types.ObjectId.isValid(siteId) ? ((await MarketingSite.findOne({ _id: siteId, companyId: ctx.companyId }).lean()) as IMarketingSite | null) : null
    if (!site) throw new DomainError(404, "Site não encontrado")
    return site
}

export async function findForm(ctx: CompanyContext, siteId: string, formId: string): Promise<IMarketingForm> {
    const site = await findSite(ctx, siteId)
    const form = Types.ObjectId.isValid(formId) ? ((await MarketingForm.findOne({ ...(await siteScopeFilter(ctx)), _id: formId, siteId: site._id }).lean()) as IMarketingForm | null) : null
    if (!form) throw new DomainError(404, "Formulário não encontrado")
    return form
}

export async function findPending(ctx: CompanyContext, submissionId: string): Promise<IMarketingSubmission> {
    await dbConnect()
    const submission = Types.ObjectId.isValid(submissionId)
        ? ((await MarketingSubmission.findOne({ ...(await siteScopeFilter(ctx)), _id: submissionId, estado: "pendente", dadosVencemEm: { $gt: new Date() } }).lean()) as IMarketingSubmission | null)
        : null
    if (!submission) throw new DomainError(404, "Recebimento não encontrado")
    return submission
}

export const editConflict = () => new DomainError(409, "O cadastro foi alterado por outra pessoa. Recarregue e tente de novo.", "MARKETING_SITE_CONFLICT")
