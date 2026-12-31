import { dbConnect } from "@/lib/db"
import { Company } from "@/lib/db/models/Company"
import { MarketingMetaForm } from "@/lib/db/models/MarketingMetaForm"
import { MarketingMetaPage, type IMarketingMetaPage } from "@/lib/db/models/MarketingMetaPage"
import { MarketingMetaReceipt } from "@/lib/db/models/MarketingMetaReceipt"
import { encryptSecret } from "@/lib/crypto/secretBox"
import { getRetentionPolicy } from "../../services/policy-service"
import { addDays } from "../../utils/expiration"
import { LEAD_ADS } from "../constants"
import type { LeadgenValue } from "../schemas"
import { submissionKey } from "../utils/identity"
import { recoveryDays } from "../utils/retention"
import { leadAdsUnavailable } from "./connection-service"
import { publishReceiptsUpdated } from "./events"
import { countReceived } from "./telemetry"

/**
 * Guarda a submissão para cada empresa que conectou a página E ativou o formulário (ZC-96, 3.4). O que não é de ninguém
 * é ignorado em silêncio. Lança se não gravar: a Meta entrega de novo. Devolve quantos recebimentos são novos.
 */
export async function storeSubmission(value: LeadgenValue, now = new Date()): Promise<number> {
    await dbConnect()
    const submetidaEm = new Date(value.created_time * 1000)
    const pages = (await MarketingMetaPage.find({ pageId: value.page_id, estado: { $ne: "desconectada" } }).select("companyId").lean()) as Array<Pick<IMarketingMetaPage, "companyId">>
    if (pages.length === 0) return 0
    const policy = await getRetentionPolicy()
    let stored = 0
    for (const { companyId } of pages) {
        // A hora da Meta vem em segundos: sem a folga, a submissão do mesmo segundo da ativação ficaria de fora.
        const form = await MarketingMetaForm.exists({ companyId, pageId: value.page_id, formId: value.form_id, ativo: true, ativadoEm: { $lte: new Date(submetidaEm.getTime() + 999) } })
        if (!form || !(await Company.exists({ _id: companyId, ativa: true })) || (await leadAdsUnavailable(String(companyId)))) continue
        const chave = submissionKey({ companyId: String(companyId), pageId: value.page_id, formId: value.form_id, leadgenId: value.leadgen_id })
        const result = await MarketingMetaReceipt.updateOne(
            { companyId, chave },
            {
                $setOnInsert: {
                    pageId: value.page_id,
                    formId: value.form_id,
                    leadgenId: encryptSecret(value.leadgen_id),
                    submetidaEm,
                    recebidaEm: now,
                    estado: "recebido",
                    proximaEm: now,
                    expiraEm: addDays(now, recoveryDays(policy)),
                    politicaVersao: policy.versao,
                    apagarEm: addDays(now, LEAD_ADS.controleDias),
                },
            },
            { upsert: true },
        ).catch((error: unknown) => {
            // Duas entregas ao mesmo tempo: a outra gravou.
            if ((error as { code?: number }).code === 11000) return null
            throw error
        })
        if (!result?.upsertedCount) continue
        stored += 1
        countReceived()
        await publishReceiptsUpdated(String(companyId))
    }
    return stored
}
