import { JEV_INPUT_PRICE_PER_MILLION_USD } from "../usage-events"
import type { ModelPrice } from "./types"

/**
 * Tarifa do JEV (TypeSafe) como custo de tabela (ZC-63, módulo PURO; só no CRM): US$ 0,042 por 1M de tokens de
 * entrada; saída gratuita. O mesmo preço para todos os modelos do JEV e sem cache cobrado à parte.
 */
export const JEV_PRICE: ModelPrice = {
    source: "jev-tariff",
    tiers: [{ maxContext: null, rates: { inputPerMTok: JEV_INPUT_PRICE_PER_MILLION_USD, outputPerMTok: 0, cacheReadPerMTok: null, cacheWritePerMTok: null } }],
    catalogAt: null,
}
