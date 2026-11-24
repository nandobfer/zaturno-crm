import { universeLayoutSchema, type UniverseLayoutConfig } from "@engramind/client"

/**
 * Layout dos universos de memórias do CRM (ZC-36): fixo, aprovado pelo dono — sem tela de configuração. Anéis a
 * partir de 150 px (+200 px por anel, 120 px entre vagas, mínimo 6 por anel, giro de 34,95°), mais novas por fora,
 * agrupadas por similaridade com uma aresta por memória, desvio com semente 0 (posições determinísticas),
 * partículas de 10 a 50 px pulsando as criadas pelo agente e 200 memórias por página. Módulo puro.
 */
export const UNIVERSE_LAYOUT_JSON = {
    $schema: "engramind-universe-layout",
    version: 1,
    layout: "rings",
    order: "newest-outside",
    orderBy: "created",
    grouping: "similarity",
    balance: "proportional",
    firstRadius: 150,
    ringGap: 200,
    slot: 120,
    minPerRing: 6,
    ringRotationDeg: 34.95,
    spiralSpacing: 48,
    spiralAngleDeg: 137.508,
    angleJitter: 35,
    radiusJitter: 32,
    jitterSeed: 0,
    avoidOverlap: true,
    minDistance: 42,
    particleMinPx: 10,
    particleMaxPx: 50,
    links: "related",
    relatedMax: 1,
    authorLinks: false,
    authorHighlight: "pulse",
    memoryPageSize: 200,
} as const

/** O identificador do formato e a versão são do arquivo; o schema da lib valida os campos (estrito). */
export function layoutFields(json: Record<string, unknown>): Record<string, unknown> {
    return Object.fromEntries(Object.entries(json).filter(([key]) => key !== "$schema" && key !== "version"))
}

export const UNIVERSE_LAYOUT: UniverseLayoutConfig = universeLayoutSchema.parse(layoutFields(UNIVERSE_LAYOUT_JSON))
