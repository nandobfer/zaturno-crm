import { dbConnect } from "@/lib/db"
import { Product } from "@/lib/db/models/Product"
import { logger } from "@/lib/logger"
import { brasiliaDay, brasiliaDayStart } from "@/features/offers/constants"
import { PRODUCTS_EVENT } from "../constants"
import { publishCatalogEvent } from "./catalog-events"

/**
 * Rotina interna `precos-virada-vigencia` (ADR 0004, D-P11; diária às 00:00 de Brasília): avisa as
 * empresas que têm preço começando hoje, para as telas abertas refazerem produtos e ofertas. Só
 * avisa — o preço é calculado na leitura e já vira sozinho.
 */
// ponytail: varre `precos.vigenteDesde` sem índice; indexar se o catálogo crescer muito.
export async function notifyPriceVigencia(now = new Date()): Promise<string> {
    await dbConnect()
    const hoje = brasiliaDayStart(brasiliaDay(now))
    const companyIds = (await Product.distinct("companyId", { "precos.vigenteDesde": hoje })).map(String)
    for (const companyId of companyIds) await publishCatalogEvent(companyId, PRODUCTS_EVENT, { origem: "vigencia" })
    if (companyIds.length) logger.info({ empresas: companyIds }, "[products] Virada de preço avisada")
    return companyIds.length ? `${companyIds.length} empresa(s) com preço novo hoje` : "Nenhum preço novo hoje"
}
