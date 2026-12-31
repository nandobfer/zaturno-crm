import type { IMarketingEventVersion } from "@/lib/db/models/MarketingEventVersion"
import type { ConversionFact } from "../constants"

type VersionRule = Pick<IMarketingEventVersion, "acontecimento" | "referencia" | "ativo" | "inicio" | "fim">

/** Versões que valiam no instante do fato, mesmo que o processamento seja posterior. */
export function matchingVersions<T extends VersionRule>(versions: readonly T[], fact: { acontecimento: ConversionFact; referencia: string | null; em: Date }): T[] {
    return versions.filter(
        (version) =>
            version.ativo &&
            version.acontecimento === fact.acontecimento &&
            (version.referencia ?? null) === fact.referencia &&
            version.inicio.getTime() <= fact.em.getTime() &&
            (!version.fim || version.fim.getTime() > fact.em.getTime()),
    )
}
