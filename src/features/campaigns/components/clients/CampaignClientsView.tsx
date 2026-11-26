"use client"

import { useMemo, useState } from "react"
import { Building2, Gem, Lock, Map as MapIcon, Megaphone, Award, UserRound, Users } from "lucide-react"
import { OptionTabs } from "@/components/crm/option-tabs"
import { EmptyState } from "@/components/feedback/EmptyState"
import { ErrorState } from "@/components/feedback/ErrorState"
import { CadastroMultiSelect } from "@/features/cadastros/components/CadastroMultiSelect"
import { CadastroTableCard } from "@/features/cadastros/components/CadastroTableCard"
import { CadastroTableSkeleton } from "@/features/cadastros/components/CadastroTableSkeleton"
import { FilterGroup } from "@/features/cadastros/components/FilterGroup"
import { ListFilters } from "@/features/cadastros/components/ListFilters"
import { ClientSheet } from "@/features/clients/components/ClientSheet"
import { useCompanySlug } from "@/features/companies/hooks/useCompanySlug"
import { useCampaignReportRealtime } from "@/features/dashboard/hooks/useCampaignReport"
import { usePermissions } from "@/features/users/hooks/usePermissions"
import { useCampaignClients, useCampaignClientsFilters } from "../../hooks/useCampaignClients"
import { CLIENT_SITUATION_LABEL, CLIENT_SITUATIONS, filterCampaignClients, frozenClasses, NOT_INDICATED, situationCounts } from "../../utils/campaign-clients-filter"
import { INDICATION_LABELS, INDICATION_REASONS, NO_CLASS, NO_CLASS_LABEL } from "@/features/classificador/constants"
import { CampaignPageHeader } from "../CampaignPageHeader"
import { CampaignClientsTable } from "./CampaignClientsTable"

const statusOf = (error: unknown) => (error as { response?: { status?: number } } | null)?.response?.status

/**
 * Tela "Clientes" da campanha: quem recebeu a mensagem, quem ficou de fora e por quê, e o que
 * virou venda. Filtros no padrão das listas (`ListFilters`) e na URL.
 */
export function CampaignClientsView({ id }: { id: string }) {
    const slug = useCompanySlug()
    const { can, isLoading: loadingPermissions } = usePermissions()
    const [filters, setFilters, resetFilters] = useCampaignClientsFilters()
    const query = useCampaignClients(id, filters)
    const [openClient, setOpenClient] = useState<string | null>(null)
    useCampaignReportRealtime()

    const all = useMemo(() => query.data?.clientes ?? [], [query.data])
    const counts = useMemo(() => situationCounts(all), [all])
    const rows = useMemo(() => filterCampaignClients(all, filters), [all, filters])
    // Agente Classificador: só quando a classe e o motivo foram congelados na aprovação.
    const showClassificador = all.some((client) => client.classificador)
    const classes = useMemo(() => frozenClasses(all), [all])
    const set = (patch: Partial<typeof filters>) => setFilters({ ...filters, ...patch })

    if (!loadingPermissions && !can("campaigns.clients")) {
        return <EmptyState icon={Lock} title="Sem acesso aos clientes da campanha" description="Seu cargo não permite ver os clientes das campanhas. Fale com o administrador." />
    }
    if (query.isError && statusOf(query.error) === 404) {
        return <EmptyState icon={Megaphone} title="Campanha não encontrada" description="Ela não existe ou está fora do seu escopo." />
    }

    const data = query.data
    const opcoes = data?.opcoes
    return (
        <div className="flex flex-col gap-6">
            <CampaignPageHeader
                title={data ? `Clientes · ${data.campanha.codigo}` : "Clientes da campanha"}
                description={`${data?.campanha.nome ?? "Campanha"}: quem recebeu a mensagem, quem ficou de fora e por quê, e o que virou venda.`}
                status={data?.campanha.status}
                trail={{ label: `Campanha ${data?.campanha.codigo ?? ""}`.trim(), href: `/${slug}/campanhas/${id}` }}
            />
            <ListFilters
                total={rows.length}
                onClear={resetFilters}
                search={{ value: filters.busca, onChange: (busca) => set({ busca }), placeholder: "Buscar cliente, documento ou vendedor" }}
                secondary={
                    opcoes && (opcoes.regionais.length > 1 || opcoes.filiais.length > 1 || opcoes.vendedorVisivel) ? (
                        <>
                            {opcoes.regionais.length > 1 && (
                                <FilterGroup label="Regional" className="min-w-[180px] flex-1">
                                    <CadastroMultiSelect className="h-10" options={opcoes.regionais.map((item) => ({ value: item.id, label: item.nome }))} selected={filters.regional} onSelect={(regional) => set({ regional, filiais: [], vendedores: [] })} placeholder="Todas" icon={MapIcon} />
                                </FilterGroup>
                            )}
                            {opcoes.filiais.length > 1 && (
                                <FilterGroup label="Filial" className="min-w-[180px] flex-1">
                                    <CadastroMultiSelect className="h-10" options={opcoes.filiais.map((item) => ({ value: item.id, label: item.nome }))} selected={filters.filiais} onSelect={(filiais) => set({ filiais, vendedores: [] })} placeholder="Todas" icon={Building2} searchable />
                                </FilterGroup>
                            )}
                            {opcoes.vendedorVisivel && (
                                <FilterGroup label="Vendedor" className="min-w-[180px] flex-1">
                                    <CadastroMultiSelect className="h-10" options={opcoes.vendedores.map((item) => ({ value: item.id, label: item.nome }))} selected={filters.vendedores} onSelect={(vendedores) => set({ vendedores })} placeholder="Todos" icon={UserRound} searchable />
                                </FilterGroup>
                            )}
                        </>
                    ) : undefined
                }
            >
                <FilterGroup label="Situação" className="min-w-[320px] flex-1">
                    <OptionTabs
                        aria-label="Situação"
                        value={filters.situacao}
                        onChange={(situacao) => set({ situacao })}
                        options={CLIENT_SITUATIONS.map((situacao) => ({ value: situacao, label: `${CLIENT_SITUATION_LABEL[situacao]} (${counts[situacao]})` }))}
                    />
                </FilterGroup>
                {showClassificador && (
                    <>
                        <FilterGroup label="Classe" className="min-w-[160px] flex-1">
                            <CadastroMultiSelect className="h-10" options={[...classes.map((item) => ({ value: item.nome, label: item.nome })), { value: NO_CLASS, label: NO_CLASS_LABEL }]} selected={filters.classe} onSelect={(classe) => set({ classe })} placeholder="Todas" icon={Gem} />
                        </FilterGroup>
                        <FilterGroup label="Motivo" className="min-w-[180px] flex-1">
                            <CadastroMultiSelect
                                className="h-10"
                                options={[...INDICATION_REASONS.map((reason) => ({ value: reason, label: INDICATION_LABELS[reason] })), { value: NOT_INDICATED, label: "Não indicado" }]}
                                selected={filters.motivo}
                                onSelect={(motivo) => set({ motivo })}
                                placeholder="Todos"
                                icon={Award}
                            />
                        </FilterGroup>
                    </>
                )}
            </ListFilters>
            <CadastroTableCard>
                {query.isLoading ? (
                    <CadastroTableSkeleton columns={6} />
                ) : query.isError || !data ? (
                    <ErrorState title="Não foi possível carregar os clientes da campanha" onRetry={() => void query.refetch()} />
                ) : rows.length === 0 ? (
                    <EmptyState
                        icon={Users}
                        title={all.length ? "Nenhum cliente com esses filtros" : "Nenhum cliente da campanha no seu escopo"}
                        description={all.length ? "Ajuste ou limpe os filtros para ver os clientes." : "Os clientes aparecem aqui quando a campanha é aprovada e o público é congelado."}
                        actionLabel={all.length ? "Limpar filtros" : undefined}
                        onAction={all.length ? resetFilters : undefined}
                    />
                ) : (
                    <CampaignClientsTable clients={rows} indicators={data.indicadoresVolume} onOpen={setOpenClient} showClassificador={showClassificador} />
                )}
            </CadastroTableCard>
            <ClientSheet clientId={openClient} onOpenChange={(open) => !open && setOpenClient(null)} />
        </div>
    )
}
