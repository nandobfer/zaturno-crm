import { MarketingMetaWhatsAppConnection } from "@/lib/db/models/MarketingMetaWhatsAppConnection"
import type { CompanyContext } from "@/lib/auth/context"
import { checkProof, issueProof } from "../meta/activation-proof"
import { findConnection } from "./connection-service"

/** Confirmação de ativar um vínculo da Meta Ads — WhatsApp (ZC-100). */

export const issueActivationProof = (ctx: CompanyContext, id: string, revisao: number, now = Date.now()) =>
    issueProof(
        {
            find: findConnection,
            store: async ({ _id, companyId, revisao: lida }, confirmacaoAtivacao) => (await MarketingMetaWhatsAppConnection.updateOne({ _id, companyId, revisao: lida }, { $set: { confirmacaoAtivacao } })).matchedCount > 0,
        },
        ctx,
        id,
        revisao,
        now,
    )

export const assertActivationProof = (ctx: CompanyContext, id: string, revisao: number, confirmacao: string | undefined, now = Date.now()) => checkProof({ find: findConnection }, ctx, id, revisao, confirmacao, now)
