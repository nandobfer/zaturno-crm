import * as fx from "@nandobfer/integracoes/fx-ptax/server"
import { configureFxPtax, type FxPtaxServerOptions } from "@nandobfer/integracoes/fx-ptax/server"
import { FxRateDaily } from "@/lib/db/models/FxRateDaily"
import { integrationChannel, publishToChannels } from "@/lib/pusher/channels"
import { AI_BILLING_UPDATED_EVENT } from "../schemas"

/**
 * PTAX diária (ZC-63) pelo módulo `@nandobfer/integracoes/fx-ptax` (ZC-71): cotação de venda do Banco Central gravada
 * por dia corrido em `fx_rates_daily`. O CRM injeta o modelo da coleção e o aviso às telas de custos de IA
 * (`ai-billing-updated` no canal da integração de IA) quando o preenchimento grava cotações.
 */

export const FX_PTAX_MODULE_OPTIONS: FxPtaxServerOptions = {
    model: () => FxRateDaily,
    onRatesUpdated: () => publishToChannels([integrationChannel("ai")], AI_BILLING_UPDATED_EVENT, { kind: "fx" }),
}

// Também fora da central (rotina e custos de IA importam este módulo direto).
configureFxPtax(FX_PTAX_MODULE_OPTIONS)

/** O módulo lê a integração pela central: ela sobe no primeiro uso. */
const ready = () => import("@/lib/integrations/runtime")

export async function fetchPtaxPeriod(...args: Parameters<typeof fx.fetchPtaxPeriod>) {
    await ready()
    return fx.fetchPtaxPeriod(...args)
}
export async function fillFxRates(...args: Parameters<typeof fx.fillFxRates>) {
    await ready()
    return fx.fillFxRates(...args)
}
export async function loadFxRates(...args: Parameters<typeof fx.loadFxRates>) {
    await ready()
    return fx.loadFxRates(...args)
}
export async function runFxPtaxRoutine(...args: Parameters<typeof fx.runFxPtaxRoutine>) {
    await ready()
    return fx.runFxPtaxRoutine(...args)
}
export function requestFxBackfill(...args: Parameters<typeof fx.requestFxBackfill>) {
    void ready().then(() => fx.requestFxBackfill(...args))
}
