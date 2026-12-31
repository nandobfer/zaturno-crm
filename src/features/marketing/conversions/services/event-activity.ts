import type { ClientSession } from "mongoose"
import type { IMarketingConversion } from "@/lib/db/models/MarketingConversion"
import { MarketingEventVersion, type IMarketingEventVersion } from "@/lib/db/models/MarketingEventVersion"

/** Algum evento seguiu ativo desde o fato? Desativar bloqueia o que estava pendente, mesmo que o evento volte depois. */
export async function isAnyEventActive({ companyId, eventos }: { companyId: IMarketingConversion["companyId"]; eventos: ReadonlyArray<Pick<IMarketingEventVersion, "definitionId" | "versao">> }, session?: ClientSession): Promise<boolean> {
    const stops = (await MarketingEventVersion.find({ companyId, definitionId: { $in: eventos.map((event) => event.definitionId) }, ativo: false }, "definitionId versao", { session }).lean()) as Array<Pick<IMarketingEventVersion, "definitionId" | "versao">>
    return eventos.some((event) => !stops.some((stop) => String(stop.definitionId) === String(event.definitionId) && stop.versao > event.versao))
}
