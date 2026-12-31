/** Gerador de links (ZC-94): parâmetros e macros por plataforma. Módulo PURO: tela, servidor e ferramenta. */
export const LINK_PLATFORMS = ["google", "meta", "manual"] as const
export type LinkPlatform = (typeof LINK_PLATFORMS)[number]
export const LINK_PLATFORM_LABELS: Record<LinkPlatform, string> = { google: "Google Ads", meta: "Meta Ads", manual: "Manual" }

export const LINK_FIELDS = ["origem", "meio", "campanha", "termo", "conteudo", "campanhaId", "conjunto", "conjuntoId", "anuncio", "anuncioId"] as const
export type LinkField = (typeof LINK_FIELDS)[number]

/** Os `zt_*` são lidos pelo script do CRM: não existe UTM para conjunto e anúncio. */
export const LINK_PARAMS: Record<LinkField, string> = {
    origem: "utm_source",
    meio: "utm_medium",
    campanha: "utm_campaign",
    termo: "utm_term",
    conteudo: "utm_content",
    campanhaId: "utm_id",
    conjunto: "zt_conjunto",
    conjuntoId: "zt_conjunto_id",
    anuncio: "zt_anuncio",
    anuncioId: "zt_anuncio_id",
}
export const LINK_FIELD_LABELS: Record<LinkField, string> = {
    origem: "Origem",
    meio: "Meio",
    campanha: "Campanha (nome)",
    termo: "Termo",
    conteudo: "Conteúdo",
    campanhaId: "Id da campanha",
    conjunto: "Conjunto (nome)",
    conjuntoId: "Id do conjunto",
    anuncio: "Anúncio (nome)",
    anuncioId: "Id do anúncio",
}

export interface LinkMacro {
    valor: string
    rotulo: string
}

/**
 * Macros documentadas pelas plataformas: ValueTrack (support.google.com/google-ads/answer/6305348) e parâmetros
 * dinâmicos da Meta (facebook.com/business/help/2360940870872492). O Google não tem macro com o nome da campanha.
 */
export const LINK_MACROS: Record<LinkPlatform, readonly LinkMacro[]> = {
    google: [
        { valor: "{campaignid}", rotulo: "Id da campanha" },
        { valor: "{adgroupid}", rotulo: "Id do grupo de anúncios" },
        { valor: "{creative}", rotulo: "Id do anúncio" },
        { valor: "{keyword}", rotulo: "Palavra-chave" },
        { valor: "{matchtype}", rotulo: "Tipo de correspondência" },
        { valor: "{network}", rotulo: "Rede" },
        { valor: "{device}", rotulo: "Dispositivo" },
        { valor: "{placement}", rotulo: "Posicionamento" },
        { valor: "{targetid}", rotulo: "Id da segmentação" },
    ],
    meta: [
        { valor: "{{campaign.name}}", rotulo: "Nome da campanha" },
        { valor: "{{campaign.id}}", rotulo: "Id da campanha" },
        { valor: "{{adset.name}}", rotulo: "Nome do conjunto" },
        { valor: "{{adset.id}}", rotulo: "Id do conjunto" },
        { valor: "{{ad.name}}", rotulo: "Nome do anúncio" },
        { valor: "{{ad.id}}", rotulo: "Id do anúncio" },
        { valor: "{{site_source_name}}", rotulo: "Rede (Facebook, Instagram…)" },
        { valor: "{{placement}}", rotulo: "Posicionamento" },
    ],
    manual: [],
}

type LinkValues = Record<LinkField, string>
const EMPTY = Object.fromEntries(LINK_FIELDS.map((field) => [field, ""])) as LinkValues
/** Preenchimento inicial de cada plataforma. */
export const LINK_PRESETS: Record<LinkPlatform, LinkValues> = {
    google: { ...EMPTY, origem: "google", meio: "cpc", termo: "{keyword}", campanhaId: "{campaignid}", conjuntoId: "{adgroupid}", anuncioId: "{creative}" },
    meta: { ...EMPTY, origem: "facebook", meio: "paid_social", campanha: "{{campaign.name}}", campanhaId: "{{campaign.id}}", conjunto: "{{adset.name}}", conjuntoId: "{{adset.id}}", anuncio: "{{ad.name}}", anuncioId: "{{ad.id}}" },
    manual: EMPTY,
}

export const LINK_PLATFORM_NOTES: Record<LinkPlatform, string> = {
    google: "O Google Ads substitui as macros só quando o anúncio é clicado e não informa o nome da campanha: escreva o nome no campo Campanha. A palavra-chave fica vazia em campanhas sem palavras-chave.",
    meta: "A Meta substitui as macros quando o anúncio é clicado. Os nomes ficam como estavam na primeira publicação do anúncio, mesmo que mudem depois; os ids não mudam.",
    manual: "Os valores vão para o link exatamente como você escrever.",
}
