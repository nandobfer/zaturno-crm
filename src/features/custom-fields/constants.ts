/** Campos personalizados por empresa — módulo puro, usado no servidor e no cliente. */

/** Entidades que têm campos: cliente (fases 2–4), contato (fase 5b) e produto. Lead e oferta não têm. */
export const CUSTOM_FIELD_ENTITIES = ["clientes", "contatos", "produtos"] as const
export type CustomFieldEntity = (typeof CUSTOM_FIELD_ENTITIES)[number]

/** Entidades da "Ficha do cliente" (`settings.clientprofile.*`); produto fica em Configurações › Produtos (`settings.products.*`). */
export const CLIENT_FIELD_ENTITIES: readonly CustomFieldEntity[] = ["clientes", "contatos"]
export const PRODUCT_FIELD_ENTITIES: readonly CustomFieldEntity[] = ["produtos"]

export const CUSTOM_FIELD_TYPES = ["texto", "numero", "moeda", "data", "sim_nao", "lista", "lista_multipla"] as const
export type CustomFieldType = (typeof CUSTOM_FIELD_TYPES)[number]

export const CUSTOM_FIELD_TYPE_LABEL: Record<CustomFieldType, string> = {
    texto: "Texto",
    numero: "Número",
    moeda: "Moeda (R$)",
    data: "Data",
    sim_nao: "Sim/Não",
    lista: "Lista (uma opção)",
    lista_multipla: "Lista (várias opções)",
}

export const LIST_TYPES: readonly CustomFieldType[] = ["lista", "lista_multipla"]

/** Casas decimais de um campo Número: inteiro (sem vírgula) ou decimal (até 2 casas). Moeda tem sempre 2 casas. */
export const CUSTOM_FIELD_DECIMALS = ["inteiro", "decimal"] as const
export type CustomFieldDecimals = (typeof CUSTOM_FIELD_DECIMALS)[number]

export const CUSTOM_FIELD_DECIMALS_LABEL: Record<CustomFieldDecimals, string> = {
    inteiro: "Inteiro",
    decimal: "Decimal (até 2 casas)",
}

/** Campo Número novo nasce inteiro; o que já existia sem a opção é lido como decimal. */
export const DEFAULT_DECIMALS: CustomFieldDecimals = "inteiro"
export const LEGACY_DECIMALS: CustomFieldDecimals = "decimal"

/** Quem preenche o campo: as pessoas (cadastro e planilha) ou a fonte dona dos clientes (travado). */
export const CUSTOM_FIELD_FILLERS = ["usuarios", "fonte"] as const
export type CustomFieldFiller = (typeof CUSTOM_FIELD_FILLERS)[number]

/** Tom do "sim" de um campo sim/não destacado: alerta (ex.: títulos vencidos), positivo (ex.: VIP) ou neutro. */
export const CUSTOM_FIELD_TONES = ["neutro", "alerta", "positivo"] as const
export type CustomFieldTone = (typeof CUSTOM_FIELD_TONES)[number]

/** Como o campo aparece na ficha: destacado na faixa abaixo do nome (formato pelo tipo) ou em "Informações adicionais". */
export interface CustomFieldPresentation {
    destaque: boolean
    tom: CustomFieldTone
    /** Data mostrada como tempo decorrido ("há 3 anos"). */
    tempoDecorrido: boolean
}

export const DEFAULT_PRESENTATION: CustomFieldPresentation = { destaque: false, tom: "neutro", tempoDecorrido: false }

/**
 * Onde o campo aparece além da ficha: lista de clientes (coluna e filtro) e card do kanban do funil
 * (`funil`, só campo de cliente — ZC-46). Campanha e template não usam.
 */
export const CUSTOM_FIELD_USES = ["lista", "filtro", "funil"] as const
export type CustomFieldUse = (typeof CUSTOM_FIELD_USES)[number]

/** Usos de um campo novo: filtro ligado; coluna na lista e card do funil, não (a lista ficaria larga, o card alto). */
export const DEFAULT_USES: Record<CustomFieldUse, boolean> = { lista: false, filtro: true, funil: false }

export const CUSTOM_FIELD_USE_LABEL: Record<CustomFieldUse, string> = {
    lista: "Coluna na lista de clientes",
    filtro: "Filtro na lista de clientes",
    funil: "Card do funil de vendas",
}

/** Entidades em que cada uso existe: o card do funil mostra só campos do cliente. */
const USE_ENTITIES: Record<CustomFieldUse, readonly CustomFieldEntity[]> = {
    lista: CUSTOM_FIELD_ENTITIES,
    filtro: CUSTOM_FIELD_ENTITIES,
    funil: ["clientes"],
}

/** O uso vale para a entidade? Fora dela, o valor é sempre gravado/lido como `false`. */
export const usoDisponivel = (use: CustomFieldUse, entidade: CustomFieldEntity) => USE_ENTITIES[use].includes(entidade)

export const CUSTOM_FIELD_LIMITS = {
    /** Campos ativos por entidade na empresa. */
    porEntidade: 50,
    opcoes: 100,
    opcao: 60,
    texto: 500,
    rotulo: 60,
    descricao: 200,
    chave: 40,
    grupo: 40,
    /** Teto dos valores (mínimo 0): moeda em reais e número. */
    moedaMax: 999_999_999.99,
    numeroMax: 999_999_999,
} as const

/**
 * Finais de domínio aceitos quando o valor de um campo Texto vem sem `http(s)://` e sem `www.` (ZC-68):
 * `zaturno.com.br` vira link, `joao.silva` continua texto. Com esquema ou `www.`, qualquer final de letras vale.
 */
export const KNOWN_TLDS: ReadonlySet<string> = new Set([
    // Genéricos
    ...["com", "net", "org", "edu", "gov", "mil", "int", "info", "biz", "pro", "name", "mobi"],
    ...["io", "app", "dev", "ai", "tech", "cloud", "digital", "software", "systems", "network", "link", "tv", "cc", "me", "xyz"],
    ...["shop", "store", "online", "site", "website", "club", "agency", "company", "group", "solutions", "services", "global", "blog", "news", "media"],
    // Países
    ...["br", "pt", "us", "ca", "mx", "ar", "cl", "uy", "py", "bo", "pe", "co", "ec", "ve"],
    ...["eu", "uk", "de", "es", "fr", "it", "nl", "be", "ch", "at", "ie", "se", "no", "dk", "fi", "pl"],
    ...["jp", "cn", "in", "au", "nz", "za", "ao", "mz"],
])

/** Evento de tempo real (canal `-all` da empresa): definições criadas, alteradas, arquivadas ou reordenadas. */
export const CUSTOM_FIELDS_EVENT = "custom-fields-updated"
