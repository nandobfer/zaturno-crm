import type { CompanyContext } from "@/lib/auth/context"
import { CONNECTORS, type ConnectorCapability } from "../constants"
import { getEntitySource, type SourceRef } from "../services/data-source-service"
import { enabledPanels, resolvePanels } from "./config"
import { PANEL_PROVIDERS, type PanelProvider } from "./provider"
import type { ClientCreditDto, ClientFleetDto, ClientPurchaseSummaryDto, ClientPurchasesDto, SourceStatusDto } from "./types"

/**
 * Painéis da ficha pela fonte DONA dos clientes da empresa (ADR 0002): sem fonte, fonte sem o
 * painel, painel desligado pela empresa ou conector sem provedor → resposta vazia
 * (`vinculado: false`), nunca erro.
 */

const NONE = { quantidade: 0, valor: 0 }
const EMPTY = {
    compras: { vinculado: false, itens: [], nextOffset: null } satisfies ClientPurchasesDto,
    resumo: { vinculado: false, meses: 12, total: 0, notas: 0, ultimaCompra: null, maisComprados: [] } satisfies ClientPurchaseSummaryDto,
    credito: { vinculado: false, limite: null, limiteValidoAte: null, situacao: null, bloqueio: null, creditoSuspenso: false, vencidos: { ...NONE, desde: null }, aVencer: { ...NONE, proximo: null } } satisfies ClientCreditDto,
    frota: { vinculado: false, total: 0, modelos: [] } satisfies ClientFleetDto,
}

/** Painéis ligados da fonte, na ordem da empresa (sem configuração: todos os do conector). */
const panelsOf = (source: SourceRef) => enabledPanels(source.paineis ?? resolvePanels(CONNECTORS[source.conector].capacidades, undefined))

async function providerFor(companyId: string, painel: ConnectorCapability): Promise<PanelProvider | null> {
    const source = await getEntitySource(companyId, "clientes")
    if (!source || !panelsOf(source).includes(painel)) return null
    return PANEL_PROVIDERS[source.conector] ?? null
}

export async function getClientPurchases(ctx: CompanyContext, clientId: string, offset = 0): Promise<ClientPurchasesDto> {
    const provider = await providerFor(ctx.companyId, "compras")
    return provider?.compras ? provider.compras(ctx, clientId, offset) : EMPTY.compras
}

export async function getClientPurchaseSummary(ctx: CompanyContext, clientId: string): Promise<ClientPurchaseSummaryDto> {
    const provider = await providerFor(ctx.companyId, "compras")
    return provider?.resumo ? provider.resumo(ctx, clientId) : EMPTY.resumo
}

export async function getClientCredit(ctx: CompanyContext, clientId: string): Promise<ClientCreditDto> {
    const provider = await providerFor(ctx.companyId, "credito")
    return provider?.credito ? provider.credito(ctx, clientId) : EMPTY.credito
}

export async function getClientFleet(ctx: CompanyContext, clientId: string): Promise<ClientFleetDto> {
    const provider = await providerFor(ctx.companyId, "frota")
    return provider?.frota ? provider.frota(ctx, clientId) : EMPTY.frota
}

/** Situação da fonte dos clientes; empresa sem fonte com painéis recebe `ativo: false` e não vê nada. */
export async function getSourceStatus(companyId: string, now: Date = new Date()): Promise<SourceStatusDto> {
    const source = await getEntitySource(companyId, "clientes")
    const provider = source ? PANEL_PROVIDERS[source.conector] : undefined
    if (!source || !provider) {
        return { ativo: false, estado: "ok", mensagem: null, verificadoEm: null, sincronizadoEm: null, falha: null, fonte: source?.nome ?? null, conector: source?.conector ?? null, legenda: null, paineis: [] }
    }
    const status = await provider.status(companyId, now)
    return { ...status, fonte: source.nome, conector: source.conector, legenda: `${source.nome} · ${provider.defasagem}`, paineis: panelsOf(source) }
}
