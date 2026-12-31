import type { IMarketingMetaReceipt } from "@/lib/db/models/MarketingMetaReceipt"
import { activeConditions, effectiveExpiry, expiredCondition, type ExpiryPaths, type RetentionPolicy } from "../../utils/expiration"
import { LEAD_ADS } from "../constants"

/**
 * Prazo dos dados de recuperação (ZC-96, D4) — ponto ÚNICO: até 7 dias, ou o prazo global de evidências se for menor.
 * A redução da política vale também para o que já estava guardado, mesmo antes da limpeza.
 */
const PATHS: ExpiryPaths = { marco: "recebidaEm", venceEm: "expiraEm", versao: "politicaVersao" }

export const recoveryDays = (policy: RetentionPolicy) => Math.min(LEAD_ADS.recuperacaoDias, policy.prazos.retencaoEvidencias)

export const receiptExpiry = (policy: RetentionPolicy, receipt: Pick<IMarketingMetaReceipt, "recebidaEm" | "expiraEm" | "politicaVersao">): Date =>
    effectiveExpiry(policy, "retencaoEvidencias", { marco: receipt.recebidaEm, venceEm: receipt.expiraEm, versao: receipt.politicaVersao ?? 0 })

/** Condição de Mongo: ainda dentro do prazo. */
export const recoverableReceipts = (policy: RetentionPolicy, now: Date) => ({ $and: activeConditions(policy, "retencaoEvidencias", PATHS, now) })
/** Condição de Mongo: prazo vencido, com ou sem a limpeza feita. */
export const overdueReceipts = (policy: RetentionPolicy, now: Date) => expiredCondition(policy, "retencaoEvidencias", PATHS, now)
