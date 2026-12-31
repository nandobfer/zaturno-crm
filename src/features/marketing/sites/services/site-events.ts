import { publishCompanyEvent } from "@/lib/pusher/channels"
import type { IMarketingSubmission } from "@/lib/db/models/MarketingSubmission"
import { MARKETING_UPDATED_EVENT } from "../../constants"

/** Recebimento novo ou resolvido: só os canais de quem alcança a filial, sem nenhum dado do envio. */
export async function publishSubmissionChange(submission: Pick<IMarketingSubmission, "companyId" | "filialId">): Promise<void> {
    await publishCompanyEvent({ companyId: String(submission.companyId), filialId: submission.filialId ? String(submission.filialId) : null, event: MARKETING_UPDATED_EVENT, payload: {} })
}
