import { Types } from "mongoose"
import { CampaignRecipient } from "@/lib/db/models/CampaignRecipient"
import type { CompanyContext } from "@/lib/auth/context"
import { restrictedValues, scopeMatcher } from "@/lib/permissions/scope-match"
import { loadDashboardSettings } from "@/features/dashboard-settings/services/dashboard-settings-service"
import { branchLabel, matchesFilters, sanitizeFilters } from "@/features/dashboard/utils/campaign-report-filters"
import type { ReportFilters } from "@/features/dashboard/types"
import { userDisplayNames } from "@/features/users/services/user-display-names"
import type { CampaignClientClassificadorDto, CampaignClientsDto } from "../types"
import { loadCampaignClientRows, type CampaignClientRow } from "./campaign-client-rows"
import { findCampaign } from "./campaign-service"

/**
 * Tela "Clientes" da campanha: um cliente por linha (filial, vendedor, contato ou motivo, etapa,
 * valor convertido e volumes). Campanha fora do escopo → 404 (`findCampaign`). Lista só os
 * clientes do escopo de CLIENTES do usuário (`clients.view`: filial e carteira do cadastro); os
 * filtros de regional, filial e vendedor seguem as mesmas regras do relatório e só restringem.
 */

const CLIENT_SCOPE_FIELDS = { filial: "clienteFilialId", carteira: "clienteVendedorId" } as const

/** Classe e motivo do Agente Classificador CONGELADOS na aprovação (um por cliente). */
async function frozenClassificador(companyId: string, campaignId: Types.ObjectId): Promise<Map<string, CampaignClientClassificadorDto>> {
    const rows = (await CampaignRecipient.find({ companyId: new Types.ObjectId(companyId), campaignId, classificador: { $ne: null } }).select("clientId classificador").lean()) as Array<{
        clientId: Types.ObjectId
        classificador?: { classeNome?: string | null; classeCor?: string | null; motivo?: string | null; nota?: number | null } | null
    }>
    return new Map(
        rows.map((row) => [
            String(row.clientId),
            {
                classe: row.classificador?.classeNome ? { nome: row.classificador.classeNome, cor: row.classificador.classeCor ?? "cinza" } : null,
                motivo: (row.classificador?.motivo ?? null) as CampaignClientClassificadorDto["motivo"],
                nota: row.classificador?.nota ?? null,
            },
        ]),
    )
}

export async function listCampaignClients(ctx: CompanyContext, campaignId: string, query: Partial<ReportFilters>, now = new Date()): Promise<CampaignClientsDto> {
    const campaign = await findCampaign(ctx, campaignId)
    const settings = await loadDashboardSettings(ctx.companyId)
    const data = await loadCampaignClientRows(ctx.companyId, campaign._id, settings, now)
    const scope = await ctx.scope("clients.view")
    // Carteira restrita sem "Ver o Bolsão": só os próprios clientes (os sem vendedor ficam de fora).
    const semBolsao = restrictedValues(scope, "carteira") !== null && !ctx.can("conversations.bolsao")
    const scoped = data.rows.filter(scopeMatcher<CampaignClientRow>(scope, CLIENT_SCOPE_FIELDS)).filter((row) => !semBolsao || row.clienteVendedorId !== null)
    const [sellers, frozen] = await Promise.all([userDisplayNames(new Set(scoped.map((row) => row.vendedorId).filter((id): id is string => Boolean(id)))), frozenClassificador(ctx.companyId, campaign._id)])
    const { filtros, opcoes } = sanitizeFilters(
        { regional: query.regional ?? [], filial: query.filial ?? [], vendedor: query.vendedor ?? [] },
        scoped,
        { branches: data.branches, regions: data.regions, sellers },
        restrictedValues(scope, "carteira") === null,
    )

    const clientes = scoped
        .filter((row) => matchesFilters(row, filtros))
        .map((row) => {
            const client = data.clients.get(row.clientId)!
            return {
                clientId: row.clientId,
                razaoSocial: client.razaoSocial,
                nomeFantasia: client.nomeFantasia,
                documento: client.documento,
                filial: row.filialId ? { id: row.filialId, nome: branchLabel(data.branches.get(row.filialId)) } : null,
                vendedor: row.vendedorId ? { id: row.vendedorId, nome: sellers.get(row.vendedorId) ?? "Vendedor sem acesso" } : null,
                contatado: row.contatado,
                motivo: row.motivo,
                respondeu: Boolean(row.respondeuEm),
                leadId: row.leadId,
                etapa: row.etapa,
                convertido: row.convertido,
                valor: row.valor,
                volumes: row.volumes,
                classificador: frozen.get(row.clientId) ?? null,
            }
        })
        .sort((a, b) => a.razaoSocial.localeCompare(b.razaoSocial, "pt-BR"))

    return {
        campanha: { id: String(campaign._id), codigo: campaign.codigo, nome: campaign.nome, status: campaign.status },
        filtros,
        opcoes,
        indicadoresVolume: settings.indicadoresVolume.filter((item) => item.ativo).map(({ id, nome, unidade }) => ({ id, nome, unidade })),
        clientes,
    }
}
