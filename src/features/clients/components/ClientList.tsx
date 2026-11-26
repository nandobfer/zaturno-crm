"use client"

import { useCallback, useMemo, useState } from "react"
import { useRouter } from "next/navigation"
import { Contact } from "lucide-react"
import { Button } from "@/components/zaturno/button"
import { BULK_BAR_CLEARANCE } from "@/components/bulk/BulkActionBar"
import { cn } from "@/lib/utils"
import { CadastroHeader } from "@/features/cadastros/components/CadastroHeader"
import { CadastroTableCard } from "@/features/cadastros/components/CadastroTableCard"
import { CadastroTableSkeleton } from "@/features/cadastros/components/CadastroTableSkeleton"
import { useUrlFilters } from "@/features/cadastros/hooks/useUrlFilters"
import { EmptyState } from "@/components/feedback/EmptyState"
import { ErrorState } from "@/components/feedback/ErrorState"
import { useCompanyBranches, useCompanyHasBranches, useCompanyMembers } from "@/features/companies/hooks/useCompanyDirectory"
import { usePermissions } from "@/features/users/hooks/usePermissions"
import { useClients } from "../hooks/useClients"
import { useClientListExport } from "../hooks/useClientListExport"
import { useActiveCustomFields } from "@/features/custom-fields/hooks/useCustomFields"
import { validFieldFilters } from "@/features/custom-fields/filters"
import { useCompanySlug } from "@/features/companies/hooks/useCompanySlug"
import { SourceStatusNotice } from "./source-panels/SourceStatusNotice"
import { BOLSAO_SELLER_FILTER, ClientFilters, CLIENT_FILTER_SCHEMA, DEFAULT_CLIENT_FILTERS } from "./ClientFilters"
import { ClientImportControls } from "./ClientImportControls"
import { ClientExportMenu } from "./ClientExportMenu"
import { ClientSelectionBar } from "./ClientSelectionBar"
import { ClientTable } from "./ClientTable"
import { QuickClientDialog } from "./QuickClientDialog"
import { PAGE_TITLES } from "@/features/layout/page-titles"
import { useClassificadorStatus } from "@/features/classificador/hooks/useClassificador"
import { guideTarget } from "@/features/guides/catalog/targets"

/**
 * Tela de clientes da empresa: filtros na URL, lista virtualizada, cadastro e importação. Abrir ou
 * cadastrar um cliente leva à página dele; a busca e os filtros ficam guardados para a volta.
 */
export function ClientList() {
    const { can } = usePermissions()
    const router = useRouter()
    const slug = useCompanySlug()
    const [urlFilters, setFilters, resetFilters] = useUrlFilters(DEFAULT_CLIENT_FILTERS, CLIENT_FILTER_SCHEMA)
    const [creating, setCreating] = useState(false)
    const openClient = useCallback(
        (clientId: string) => {
            router.push(`/${slug}/clientes/${clientId}`)
        },
        [router, slug],
    )
    const branches = useCompanyBranches("clients")
    const members = useCompanyMembers()
    // Sem filiais na empresa, filtro e coluna de filial somem (enquanto carrega, mantém o padrão).
    const showBranch = useCompanyHasBranches().data !== false
    const customFieldsQuery = useActiveCustomFields("clientes")
    const customFields = useMemo(() => customFieldsQuery.data ?? [], [customFieldsQuery.data])
    const fieldFilters = useMemo(() => customFields.filter((def) => def.usos.filtro), [customFields])
    // Só os filtros de campo que ainda valem: um filtro antigo na URL (campo arquivado, desmarcado ou sem
    // permissão) é ignorado e sai da URL na próxima mudança de filtro, sem derrubar a lista.
    const campos = useMemo(() => validFieldFilters(urlFilters.campos, fieldFilters), [urlFilters.campos, fieldFilters])
    // Sem "Ver o Bolsão", a opção "Bolsão" (`vendedor=sem`) some e um link antigo com ela é ignorado.
    const canBolsao = can("conversations.bolsao")
    const vendedor = useMemo(() => (canBolsao ? urlFilters.vendedor : urlFilters.vendedor.filter((id) => id !== BOLSAO_SELLER_FILTER)), [urlFilters.vendedor, canBolsao])
    // Agente Classificador: coluna Classe e filtros só com ele ligado (desligado, os filtros da URL são ignorados).
    const classificador = useClassificadorStatus().data
    const classificadorClasses = classificador?.ativo ? classificador.classes : null
    const filters = useMemo(
        () => ({ ...urlFilters, campos, vendedor, classe: classificadorClasses ? urlFilters.classe : [], recompra: classificadorClasses ? urlFilters.recompra : [] }),
        [urlFilters, campos, vendedor, classificadorClasses],
    )
    const fieldsReady = urlFilters.campos.length === 0 || !customFieldsQuery.isPending
    const query = useClients(filters, fieldsReady)
    const fieldColumns = customFields.filter((def) => def.usos.lista)
    const clientSource = query.data?.pages[0]?.fonteClientes ?? null
    // Situação de compra (filtro e coluna) só quando a fonte já trouxe a última compra.
    const showPurchases = Boolean(clientSource?.sincronizadoEm)

    const items = useMemo(() => query.data?.pages.flatMap((page) => page.items) ?? [], [query.data])
    const total = query.data?.pages[0]?.total ?? 0
    const hasFilters =
        filters.busca.trim() !== "" ||
        filters.compraDe !== "" ||
        filters.compraAte !== "" ||
        filters.filial.length + filters.vendedor.length + filters.compras.length + filters.perfil.length + filters.campos.length + filters.classe.length + filters.recompra.length + filters.importancia.length > 0
    const loadMore = useCallback(() => void query.fetchNextPage(), [query])
    // Exportar: selecionados ou todos os do filtro; mudar o filtro zera a seleção.
    const exporter = useClientListExport(filters, total, can("clients.export"))

    return (
        <div className={cn("flex flex-col gap-6", exporter?.hasSelection && BULK_BAR_CLEARANCE)}>
            <CadastroHeader
                title={PAGE_TITLES.clients}
                description="Clientes e contatos da empresa. O cadastro cria o cliente; leads entram no funil pelo disparo de campanha."
            >
                {can("clients.import") && (
                    <div {...guideTarget("clientes.importar")}>
                        <ClientImportControls />
                    </div>
                )}
                {exporter && <ClientExportMenu count={exporter.count} selected={exporter.hasSelection} pending={exporter.pending} onExport={exporter.run} />}
                {can("clients.edit") && (
                    <Button appearance="primary" iconBefore="plus" onClick={() => setCreating(true)} {...guideTarget("clientes.novo")}>
                        Novo cliente
                    </Button>
                )}
            </CadastroHeader>
            <SourceStatusNotice />
            <div {...guideTarget("clientes.filtros")}>
                <ClientFilters
                    values={filters}
                    onChange={setFilters}
                    onClear={resetFilters}
                    total={total}
                    branches={branches.data ?? []}
                    members={members.data ?? []}
                    showBranch={showBranch}
                    showBolsao={canBolsao}
                    showPurchases={showPurchases}
                    purchasesSource={clientSource?.nome}
                    riskBand={query.data?.pages[0]?.faixaEmRisco !== false}
                    tagsAtivas={query.data?.pages[0]?.tagsAtivas}
                    fieldFilters={fieldFilters}
                    classificadorClasses={classificadorClasses}
                />
            </div>
            <div {...guideTarget("clientes.lista")}>
                <CadastroTableCard>
                    {query.isLoading ? (
                        <CadastroTableSkeleton columns={showPurchases ? 5 : 4} rows={8} />
                    ) : query.isError ? (
                        <ErrorState onRetry={() => void query.refetch()} />
                    ) : items.length === 0 ? (
                        <EmptyState
                            icon={Contact}
                            title={hasFilters ? "Nenhum cliente encontrado" : "Nenhum cliente cadastrado"}
                            description={
                                hasFilters
                                    ? "Ajuste os filtros para encontrar o que procura."
                                    : "Cadastre um cliente ou importe uma planilha com clientes e contatos."
                            }
                            actionLabel={can("clients.edit") && !hasFilters ? "Novo cliente" : undefined}
                            onAction={() => setCreating(true)}
                        />
                    ) : (
                        <ClientTable
                            items={items}
                            hasMore={Boolean(query.hasNextPage)}
                            isFetchingMore={query.isFetchingNextPage}
                            onLoadMore={loadMore}
                            onOpen={(client) => openClient(client.id)}
                            showBranch={showBranch}
                            showPurchases={showPurchases}
                            fieldColumns={fieldColumns}
                            showClass={Boolean(classificadorClasses)}
                            selection={exporter?.selection ?? null}
                        />
                    )}
                </CadastroTableCard>
            </div>
            {exporter && <ClientSelectionBar selection={exporter.selection} total={total} loadedIds={items.map((client) => client.id)} pending={exporter.pending} onExport={exporter.run} />}
            <QuickClientDialog open={creating} onOpenChange={setCreating} onCreated={(client) => openClient(client.id)} />
        </div>
    )
}
