/** Fontes de dados por empresa (ADR 0001): conectores e entidades do formato do CRM. */

import type { CustomFieldDecimals, CustomFieldPresentation, CustomFieldType } from "@/features/custom-fields/constants"
import type { PermissionKey } from "@/lib/permissions/catalog"

export const CONNECTOR_IDS = ["api", "planilha"] as const
export type ConnectorId = (typeof CONNECTOR_IDS)[number]

/**
 * Entidades que podem vir de uma fonte. Regionais e filiais não: são do cadastro do CRM (Administração
 * › Empresas). Estoque (issue #116): sem fonte = a empresa não usa estoque (nada aparece); fonte =
 * Planilha ou API. Histórico de compras (issue #125): compras por cliente × produto × filial × mês, para
 * a Demanda prevista da campanha e o filtro "Compra de produtos"; sem fonte = não usa.
 */
export const DATA_ENTITIES = ["clientes", "produtos", "ofertas", "estoque", "historicoCompras"] as const
export type DataEntity = (typeof DATA_ENTITIES)[number]

/** O que o conector sabe ler NA HORA (cartões da ficha do cliente). */
export type ConnectorCapability = "compras" | "credito" | "frota"

export interface ConnectorInfo {
    id: ConnectorId
    /** Nome padrão da fonte (aparece em "vem do {nome}"). */
    nome: string
    entidades: readonly DataEntity[]
    capacidades: readonly ConnectorCapability[]
    /** Colunas que o conector lê para os campos personalizados do cliente (ADR 0002): o campo "da fonte" se liga a uma delas. */
    colunasCampos: readonly SourceFieldColumn[]
}

/** Coluna da fonte que pode alimentar um campo personalizado (o campo precisa ter o mesmo tipo). */
export interface SourceFieldColumn {
    coluna: string
    rotulo: string
    tipo: CustomFieldType
    /** Só número: casas decimais do campo ligado à coluna (ausente = decimal). */
    casasDecimais?: CustomFieldDecimals
    descricao: string
    /** Permissão para ver o valor (o mesmo dado no cartão da ficha exige essa permissão). */
    permissao: PermissionKey | null
    /** Apresentação sugerida ao ligar a coluna (a empresa muda na tela). */
    padrao: Partial<CustomFieldPresentation>
    /** Exibição própria do valor: `frequencia` = "a cada ~N dias" (vazio = "Sem histórico suficiente"). */
    formato?: "frequencia"
}

export const CONNECTORS: Record<ConnectorId, ConnectorInfo> = {
    api: { id: "api", nome: "API de entrada", entidades: ["clientes", "produtos", "ofertas", "estoque", "historicoCompras"], capacidades: [], colunasCampos: [] },
    planilha: { id: "planilha", nome: "Planilha", entidades: ["clientes", "produtos", "ofertas", "estoque", "historicoCompras"], capacidades: [], colunasCampos: [] },
}

/** Evento de tempo real (canal da empresa): fonte trocada ou dados recebidos/sincronizados. */
export const DATA_SOURCES_EVENT = "data-sources-updated"

/** Evento de tempo real (canal da empresa): histórico de compras gravado (sincronização, planilha ou API). */
export const PURCHASE_HISTORY_EVENT = "purchase-history-updated"
