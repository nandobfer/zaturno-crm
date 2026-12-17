"use client"

import { Skeleton } from "@/components/zaturno/skeleton"
import { INTEREST_LABELS, InterestFlames } from "@/components/crm/interest-flames"
import { useCompanyBranches } from "@/features/companies/hooks/useCompanyDirectory"
import { PURCHASE_STATUS_LABELS } from "@/features/clients/constants"
import { FREQUENCY_BAND_LABEL } from "../../../constants"
import { DEFAULT_CAMPAIGN_FILTERS, useCampaigns } from "../../../hooks/useCampaigns"
import type { CampaignInput } from "../../../schemas"
import { ReadOnlyChips, SummaryRow } from "./SummaryParts"
import { useClassificadorStatus } from "@/features/classificador/hooks/useClassificador"
import { classificadorSegmentParts } from "@/features/classificador/utils/segment-text"
import { useSegmentProductNames } from "../../../hooks/useSegmentProductNames"
import { purchaseRuleSummary } from "../../../utils/segment-summary"
import { purchasePeriodSummary } from "../../../utils/purchase-period"
import { filterText, revenueSummary } from "../../../utils/segment-filters"
import { useSegmentNames } from "../../../hooks/useSegmentNames"
import { CLIENT_FIELD_FALLBACK_LABEL } from "../../../utils/client-field-filter"
import { unclosedQuoteText } from "@/features/unclosed-quotes/utils/unclosed-quotes-text"

/** Segmento: filiais (chips por nome), filtros ativos (inclusive as regras de "Compra de produtos" e os do #197), tirados à mão e a regra fixa de opt-out. */
export function SummarySegment({ segmento }: { segmento: CampaignInput["segmento"] }) {
    const branches = useCompanyBranches("campaigns")
    const filtros = segmento.filtros
    const previousIds = filtros.campanhasAnteriores ?? []
    const campaigns = useCampaigns(DEFAULT_CAMPAIGN_FILTERS, previousIds.length > 0)
    const branchNames =
        segmento.filiais === "todas"
            ? []
            : (branches.data ?? [])
                  .filter((branch) => (segmento.filiais as string[]).includes(branch.id))
                  .sort((a, b) => a.uf.localeCompare(b.uf) || a.nome.localeCompare(b.nome, "pt-BR"))
                  .map((branch) => `${branch.nome} · ${branch.uf || "Sem UF"}`)
    const previous = (campaigns.data ?? []).filter((item) => previousIds.includes(item.id)).map((item) => `${item.codigo} · ${item.nome}`)
    const classificador = useClassificadorStatus().data
    const classificadorParts = classificador?.ativo ? classificadorSegmentParts(filtros.classificador, new Map(classificador.classes.map((item) => [item.id, item.nome]))) : []
    const bought = filtros.produtosComprados?.productIds ?? []
    const rules = filtros.compraProdutos ?? []
    const { productName } = useSegmentProductNames(segmento)
    const names = useSegmentNames(segmento)
    const tirados = segmento.excluidos?.length ?? 0

    return (
        <dl>
            <SummaryRow label="Filiais">
                {segmento.filiais === "todas" ? (
                    "Todas as filiais (inclui as criadas depois)"
                ) : branches.isLoading ? (
                    <Skeleton shape="rect" className="h-6 w-48" />
                ) : (
                    <ReadOnlyChips items={branchNames} empty="Nenhuma filial escolhida" aria-label="Filiais do segmento" />
                )}
            </SummaryRow>
            <SummaryRow label="Interesse mínimo">
                {filtros.interesseMin ? (
                    <span className="inline-flex items-center gap-2">
                        <InterestFlames value={filtros.interesseMin} /> A partir de {filtros.interesseMin} — {INTEREST_LABELS[filtros.interesseMin]}
                    </span>
                ) : (
                    "Qualquer interesse"
                )}
            </SummaryRow>
            <SummaryRow label="Etapa do funil">
                <ReadOnlyChips items={(filtros.etapas ?? []).map((stage) => names.stageLabel?.(stage) ?? stage)} empty="Todas as etapas" />
            </SummaryRow>
            {(filtros.camposCliente ?? []).map((campo) => (
                <SummaryRow key={campo.chave} label={names.clientFieldLabel?.(campo.chave) ?? CLIENT_FIELD_FALLBACK_LABEL}>
                    <ReadOnlyChips items={campo.valores} aria-label={`Opções de ${names.clientFieldLabel?.(campo.chave) ?? CLIENT_FIELD_FALLBACK_LABEL}`} />
                </SummaryRow>
            ))}
            <SummaryRow label="Situação de compra">
                <ReadOnlyChips items={(filtros.situacaoCompra ?? []).map((status) => PURCHASE_STATUS_LABELS[status])} empty="Todas as situações" />
            </SummaryRow>
            <SummaryRow label="Frequência de compra">
                {filtros.frequencia?.faixas.length ? (
                    <span className="space-y-1">
                        <span className="block text-xs text-muted-foreground">Últimos {filtros.frequencia.periodoMeses} meses</span>
                        <ReadOnlyChips items={filtros.frequencia.faixas.map((band) => FREQUENCY_BAND_LABEL[band])} />
                    </span>
                ) : (
                    <span className="text-muted-foreground">Qualquer frequência</span>
                )}
            </SummaryRow>
            {segmento.publicoPronto && <SummaryRow label="Público pronto">{segmento.publicoPronto.nome}</SummaryRow>}
            {filtros.periodoCompra?.de && <SummaryRow label="Período de compra">{purchasePeriodSummary(filtros.periodoCompra)}</SummaryRow>}
            {filtros.faturamento12m && <SummaryRow label="Faturamento 12 meses">{revenueSummary(filtros.faturamento12m)}</SummaryRow>}
            {filtros.cotacaoNaoFechada && (
                <SummaryRow label="Cotação não fechada">
                    <span data-testid="summary-unclosed">{unclosedQuoteText(filtros.cotacaoNaoFechada, productName)}</span>
                </SummaryRow>
            )}
            {filtros.carteira && <SummaryRow label="Vendedor responsável">{filterText(filtros, "carteira", names).value}</SummaryRow>}
            {rules.length > 0 && (
                <SummaryRow label="Compra de produtos">
                    <ul className="space-y-2" aria-label="Regras de compra de produtos">
                        {rules.map((rule, index) => (
                            <li key={index} className="space-y-1">
                                <span className="block">{purchaseRuleSummary(rule)}</span>
                                {/* Com o atalho, o texto já diz "os produtos da campanha". */}
                                {"productIds" in rule.produtos && <ReadOnlyChips items={rule.produtos.productIds.map((id) => productName(id) ?? "…")} aria-label={`Produtos da regra ${index + 1}`} />}
                                {"categorias" in rule.produtos && <ReadOnlyChips items={rule.produtos.categorias} aria-label={`Categorias da regra ${index + 1}`} />}
                            </li>
                        ))}
                    </ul>
                </SummaryRow>
            )}
            {bought.length > 0 && (
                <SummaryRow label="Comprou o produto">
                    <span className="space-y-1">
                        <span className="block text-xs text-muted-foreground">Últimos {filtros.produtosComprados?.meses} meses</span>
                        <ReadOnlyChips items={bought.map((id) => productName(id) ?? "…")} />
                    </span>
                </SummaryRow>
            )}
            {classificadorParts.length > 0 && (
                <SummaryRow label="Agente Classificador">
                    <span data-testid="summary-classificador">{classificadorParts.join(" · ")}</span>
                </SummaryRow>
            )}
            <SummaryRow label="UF">
                <ReadOnlyChips items={filtros.ufs ?? []} empty="Todas as UFs" />
            </SummaryRow>
            <SummaryRow label="Cidades">
                <ReadOnlyChips items={filtros.cidades ?? []} empty="Todas as cidades" />
            </SummaryRow>
            {previousIds.length > 0 && (
                <SummaryRow label="Participou da campanha">
                    {campaigns.isLoading ? <Skeleton shape="rect" className="h-6 w-48" /> : <ReadOnlyChips items={previous} />}
                </SummaryRow>
            )}
            {segmento.lista?.clientIds.length ? (
                <SummaryRow label="Clientes específicos">
                    <span data-testid="summary-list">Lista importada: {segmento.lista.clientIds.length.toLocaleString("pt-BR")} {segmento.lista.clientIds.length === 1 ? "cliente" : "clientes"}</span>
                </SummaryRow>
            ) : null}
            {tirados > 0 && (
                <SummaryRow label="Tirados à mão">
                    <span data-testid="summary-removed">
                        Tirados à mão: {tirados.toLocaleString("pt-BR")} {tirados === 1 ? "cliente" : "clientes"}
                    </span>
                </SummaryRow>
            )}
            <SummaryRow label="Opt-out">Sempre excluído</SummaryRow>
        </dl>
    )
}
