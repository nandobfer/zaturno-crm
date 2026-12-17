"use client"

import { useState, type ReactNode } from "react"
import { FileText, Filter, MapPin, Award, ShoppingCart, Tags, Wallet, X, type LucideIcon } from "lucide-react"
import type { SegmentInput } from "../../schemas"
import type { AudiencePreviewDto, CampaignListItemDto } from "../../types"
import { PurchaseFilters } from "./PurchaseFilters"
import { ClassificadorSegmentFilters } from "@/features/classificador/components/campaign/ClassificadorSegmentFilters"
import type { ClassificadorStatusDto } from "@/features/classificador/types"
import { FILTER_GROUP_LABEL, groupSummary, hasActiveFilters, type FilterGroup as Group, type FilterTextOptions } from "../../utils/segment-filters"
import { FilterGroup } from "./segment/FilterGroup"
import { FunnelFilters } from "./segment/FunnelFilters"
import { ClientFieldFilters } from "./segment/ClientFieldFilters"
import { useSegmentClientFields } from "../../hooks/useSegmentClientFields"
import { useCustomFieldsRealtime } from "@/features/custom-fields/hooks/useCustomFields"
import { LocationFilters } from "./segment/LocationFilters"
import { SellerFilter } from "./segment/SellerFilter"
import { UnclosedQuoteFilter } from "./segment/UnclosedQuoteFilter"

type Filters = SegmentInput["filtros"]

const GROUP_ICON: Record<Group, LucideIcon> = { compra: ShoppingCart, cotacao: FileText, carteira: Wallet, localizacao: MapPin, funil: Filter, cliente: Tags, classificador: Award }

interface SegmentFiltersProps {
    value: Filters
    onChange: (value: Filters) => void
    previousCampaigns: CampaignListItemDto[]
    /** Prévia do público: "Em risco", histórico, contagens por opção e vendedor, carteira e faturamento (#197). */
    preview?: AudiencePreviewDto
    /** Estado do Agente Classificador (ligado: filtros Classe, Recompra e Indicados). */
    classificador?: ClassificadorStatusDto | null
    /** A campanha já tem oferta ou produtos (filtro "Indicados"). */
    hasProducts?: boolean
    /** Filiais dentro de "Localização" (só na campanha) e o texto do resumo ("Todas as filiais"). */
    branches?: { node: ReactNode; summary: string }
    /** Público pronto (Configurações): período relativo e sem as contagens da prévia. */
    preset?: boolean
    /** Nomes para os resumos dos grupos fechados. */
    names?: FilterTextOptions
    disabled?: boolean
}

/**
 * Filtros do segmento em grupos que abrem e fecham (#197): Compra (aberto), Carteira e vendedor,
 * Localização, Funil e interesse, Dados do cliente (campos de lista, ZC-87) e Agente Classificador. Nenhum filtro muda de comportamento por mudar de
 * lugar; os grupos se somam (E) e, dentro de um filtro, as opções valem qualquer uma (OU).
 */
export function SegmentFilters({ value, onChange, previousCampaigns, preview, classificador = null, hasProducts = false, branches, preset = false, names, disabled }: SegmentFiltersProps) {
    const [open, setOpen] = useState<Record<Group, boolean>>({ compra: true, cotacao: false, carteira: false, localizacao: false, funil: false, cliente: false, classificador: false })
    const clientFields = useSegmentClientFields().data ?? []
    // A assinatura fica aqui (não no conteúdo do grupo, que só monta aberto): o primeiro campo elegível faz o grupo aparecer.
    useCustomFieldsRealtime()
    // Some sem campo de lista com "Filtro na lista", a não ser que o segmento já traga o filtro (para poder removê-lo).
    const showClientFields = clientFields.length > 0 || Boolean(value.camposCliente?.length)
    // Nome dos campos no resumo do grupo: o que veio em `names` ou as definições já carregadas aqui (público pronto).
    const clientFieldLabel = (chave: string) => names?.clientFieldLabel?.(chave) ?? clientFields.find((field) => field.chave === chave)?.rotulo
    const set = (patch: Partial<Filters>) => onChange({ ...value, ...patch })
    const groupProps = (group: Group) => {
        const summary = groupSummary(value, group, { ...names, clientFieldLabel, filiais: group === "localizacao" ? branches?.summary : undefined })
        return { icon: GROUP_ICON[group], title: FILTER_GROUP_LABEL[group], summary: summary.text, count: summary.count, open: open[group], onOpenChange: (next: boolean) => setOpen((current) => ({ ...current, [group]: next })) }
    }
    // Quem só enxerga a própria carteira não vê o grupo (#197): a carteira já restringe o público.
    const showSellers = !preview?.carteiraRestrita || Boolean(value.carteira)

    return (
        <div className="space-y-3">
            <FilterGroup {...groupProps("compra")}>
                <PurchaseFilters
                    value={value}
                    onChange={set}
                    riskBand={preview ? (preview.faixaEmRisco ?? false) : preset}
                    historicoCompras={preview?.historicoCompras}
                    situacaoOpcoes={preview?.situacaoOpcoes}
                    prazosSituacao={preview?.prazosSituacao}
                    faturamento={preview?.faturamento}
                    relativePeriod={preset}
                    disabled={disabled}
                />
            </FilterGroup>
            <FilterGroup {...groupProps("cotacao")}>
                <UnclosedQuoteFilter value={value.cotacaoNaoFechada} onChange={(cotacaoNaoFechada) => set({ cotacaoNaoFechada })} disabled={disabled} />
            </FilterGroup>
            {showSellers && (
                <FilterGroup {...groupProps("carteira")}>
                    <SellerFilter value={value.carteira} onChange={(carteira) => set({ carteira })} counts={preview?.porVendedor} disabled={disabled} />
                </FilterGroup>
            )}
            <FilterGroup {...groupProps("localizacao")}>
                <LocationFilters value={value} onChange={set} branches={branches?.node} disabled={disabled} />
            </FilterGroup>
            <FilterGroup {...groupProps("funil")}>
                <FunnelFilters value={value} onChange={set} previousCampaigns={previousCampaigns} disabled={disabled} />
            </FilterGroup>
            {showClientFields && (
                <FilterGroup {...groupProps("cliente")}>
                    <ClientFieldFilters value={value} onChange={set} fields={clientFields} disabled={disabled} />
                </FilterGroup>
            )}
            {classificador?.ativo && (
                <FilterGroup {...groupProps("classificador")}>
                    <ClassificadorSegmentFilters value={value.classificador} onChange={(next) => set({ classificador: next })} status={classificador} hasProducts={hasProducts} disabled={disabled} />
                </FilterGroup>
            )}
            <div className="flex flex-wrap items-center justify-between gap-2 pt-1 text-xs text-muted-foreground">
                <span>{preset ? "Os grupos se somam (E). Dentro de um filtro, as opções marcadas valem qualquer uma (OU)." : "Campos vazios não filtram o público."}</span>
                {hasActiveFilters(value) && !disabled && (
                    <button type="button" onClick={() => onChange({})} className="inline-flex items-center gap-1 font-medium text-foreground hover:underline">
                        <X className="h-3.5 w-3.5" aria-hidden /> Limpar filtros
                    </button>
                )}
            </div>
        </div>
    )
}
