import type { CompanyContext } from "@/lib/auth/context"
import type { ConnectorId } from "../constants"
import type { ClientCreditDto, ClientFleetDto, ClientPurchaseSummaryDto, ClientPurchasesDto, SourceStatusDto } from "./types"

/**
 * O que um conector sabe ler na hora para a ficha do cliente (ADR 0002). Cada função repete o escopo
 * do cliente (404) e o isolamento da empresa na fonte. Os painéis implementados têm de bater com
 * `CONNECTORS[conector].capacidades` (há teste): `compras` = `compras` + `resumo`.
 */
export interface PanelProvider {
    /** Atualização do dado, para a legenda dos cartões ("dado de ontem"). */
    defasagem: string
    compras?(ctx: CompanyContext, clientId: string, offset: number): Promise<ClientPurchasesDto>
    resumo?(ctx: CompanyContext, clientId: string): Promise<ClientPurchaseSummaryDto>
    credito?(ctx: CompanyContext, clientId: string): Promise<ClientCreditDto>
    frota?(ctx: CompanyContext, clientId: string): Promise<ClientFleetDto>
    /** Situação da fonte para a empresa, sem chamar a fonte (último teste de conexão e sincronização). */
    status(companyId: string, now: Date): Promise<Omit<SourceStatusDto, "fonte" | "conector" | "legenda" | "paineis">>
}

// Nenhum conector atual lê painéis na hora; o contrato fica pronto para o próximo que ler.
export const PANEL_PROVIDERS: Partial<Record<ConnectorId, PanelProvider>> = {}
