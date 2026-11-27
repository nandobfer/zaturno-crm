"use client"

import { BellOff, Building2, MessageCircle, Phone } from "lucide-react"
import { InfiniteRowList } from "@/components/crm/infinite-row-list"
import { SelectionCheckbox } from "@/components/crm/selection-checkbox"
import type { LeadSelectionState } from "@/features/funnel/hooks/useLeadSelection"
import { cn } from "@/lib/utils"
import { PURCHASE_STATUS_LABELS } from "../constants"
import { PURCHASE_STATUS_TONE, purchaseStatusHint } from "./PurchaseStatusBadge"
import { formatDay } from "./source-panels/panel-format"
import { formatDocument } from "../utils/document"
import { CONTACT_PHONE_HINT, contactPhoneKind, formatContactPhone, formatPhone } from "../utils/phone"
import type { ClientListItemDto } from "../types"
import type { CustomFieldDto } from "@/features/custom-fields/types"
import { formatCustomFieldValue } from "@/features/custom-fields/utils/format"
import { CustomFieldText } from "@/features/custom-fields/components/CustomFieldValueLink"
import { PurchaseTags } from "./PurchaseTags"
import { clientSellerLabel } from "../utils/client-bolsao"
import { ClassificadorClassBadge } from "@/features/classificador/components/ClassificadorBadges"
import { ImportanceBadge } from "@/features/client-importance/components/ImportanceBadge"

interface ClientTableProps {
    items: ClientListItemDto[]
    hasMore: boolean
    isFetchingMore: boolean
    onLoadMore: () => void
    onOpen: (client: ClientListItemDto) => void
    /** Empresa sem filiais: a coluna mostra só a localidade (cidade/UF). */
    showBranch?: boolean
    /** Empresa com ERP sincronizado: coluna "Última compra". */
    showPurchases?: boolean
    /** Campos personalizados marcados como coluna na lista. */
    fieldColumns?: CustomFieldDto[]
    /** Agente Classificador ligado: coluna "Classe" (selo com a nota). */
    showClass?: boolean
    /** Seleção de linhas para exportar; `null` = sem caixas de seleção. */
    selection?: LeadSelectionState | null
}

const ROW_HEIGHT = 60
const SELECT_CELL = "flex w-10 shrink-0 items-center justify-center"
const GRID_BASE = "grid items-center gap-3 px-3"
/** Colunas fixas + "Última compra" (fonte sincronizada) + "Importância" + uma por campo personalizado marcado como coluna. */
const gridColumns = (showPurchases: boolean, extra: number, showClass = false) =>
    ["minmax(0,2.2fr)", "minmax(0,1.2fr)", "minmax(0,1fr)", "minmax(0,1.3fr)", ...(showPurchases ? ["minmax(0,0.9fr)"] : []), "minmax(0,1fr)", ...(showClass ? ["minmax(0,0.8fr)"] : []), ...Array.from({ length: extra }, () => "minmax(0,1fr)")].join(" ")

/** Celular de WhatsApp em verde; fixo ou número sem WhatsApp em cinza, com o motivo (dica e texto curto). */
function ContactPhone({ celular, whatsappValido }: { celular: string; whatsappValido: boolean }) {
    const kind = contactPhoneKind(celular, whatsappValido)
    const hint = kind === "whatsapp" ? undefined : CONTACT_PHONE_HINT[kind]
    const Icon = kind === "whatsapp" ? MessageCircle : Phone
    return (
        <span title={hint} className={cn("flex items-center gap-1", kind === "whatsapp" ? "text-success" : "text-muted-foreground")}>
            <Icon className="h-3 w-3 shrink-0" aria-hidden />
            <span className="truncate">
                {formatContactPhone(celular, whatsappValido)}
                {kind !== "whatsapp" && <span className="sr-only">. {hint}</span>}
            </span>
            {kind === "fixo" && <span className="shrink-0 rounded bg-muted px-1 text-[10px] uppercase">fixo</span>}
        </span>
    )
}

/** Contato só com telefone fixo: cinza, com o selo "fixo" (não recebe campanha). */
function LandlinePhone({ telefone }: { telefone: string }) {
    return (
        <span title={CONTACT_PHONE_HINT.fixo} className="flex items-center gap-1 text-muted-foreground">
            <Phone className="h-3 w-3 shrink-0" aria-hidden />
            <span className="truncate">
                {formatPhone(telefone)}
                <span className="sr-only">. {CONTACT_PHONE_HINT.fixo}</span>
            </span>
            <span className="shrink-0 rounded bg-muted px-1 text-[10px] uppercase">fixo</span>
        </span>
    )
}

/** Data da última compra (do ERP) e a situação de compra (pela regra da filial do cliente ou da empresa). */
function LastPurchase({ client }: { client: ClientListItemDto }) {
    if (!client.ultimaCompraEm) return <span className="text-muted-foreground">Sem registro</span>
    return (
        <span className="min-w-0" title={purchaseStatusHint(client.situacaoCompra, client.ultimaCompraEm)}>
            <span className="block">{formatDay(client.ultimaCompraEm)}</span>
            <span className="flex items-center gap-1.5">
                <span className={cn("inline-flex items-center gap-1", PURCHASE_STATUS_TONE[client.situacaoCompra.status])}>
                    {PURCHASE_STATUS_LABELS[client.situacaoCompra.status]}
                    {/* Regra própria da filial (diferente da empresa, com ou sem a faixa "Em risco"); a dica diz qual. */}
                    {client.situacaoCompra.filial && <Building2 className="h-3 w-3 shrink-0 opacity-70" aria-label={`Regra da filial ${client.situacaoCompra.filial}`} />}
                </span>
                {/* Primeira tag de perfil e "+N" (a linha da lista tem altura fixa). */}
                <PurchaseTags tags={client.tags ?? []} max={1} className="flex-nowrap" />
            </span>
        </span>
    )
}
const TH = "text-left text-xs font-medium uppercase tracking-wider text-muted-foreground"
/** Conteúdo da linha: não captura o clique, exceto as dicas (`title`), que precisam do mouse para aparecer. */
const ROW_CONTENT = "pointer-events-none relative h-full w-full text-left [&_[title]]:pointer-events-auto"

/**
 * Linha em camadas (ZC-68): um `<button>` cobre a linha e abre a ficha; o conteúdo fica por cima sem capturar o
 * clique (`pointer-events-none`), e só o link de um campo personalizado (site) recebe o clique, numa camada acima.
 * Os elementos com dica (`title`: telefone fixo, situação de compra) voltam a receber o mouse para a dica
 * aparecer, e o clique neles sobe até o conteúdo, que abre a ficha (o link interrompe a propagação).
 */
function Row({ client, onOpen, showBranch, showPurchases, fieldColumns, showClass }: { client: ClientListItemDto; onOpen: () => void; showBranch: boolean; showPurchases: boolean; fieldColumns: CustomFieldDto[]; showClass: boolean }) {
    return (
        <div className="group relative h-full w-full border-b">
            <button type="button" onClick={onOpen} aria-label={`Abrir ficha de ${client.razaoSocial}`} className="absolute inset-0 transition-colors group-hover:bg-muted/50 focus-visible:bg-muted/60 focus-visible:outline-none" />
            <div style={{ gridTemplateColumns: gridColumns(showPurchases, fieldColumns.length, showClass) }} onClick={onOpen} className={cn(GRID_BASE, ROW_CONTENT)}>
                <span className="min-w-0">
                    <span className="flex items-center gap-1.5 truncate text-sm font-medium">
                        {client.razaoSocial}
                        {client.optOut && <BellOff className="h-3.5 w-3.5 shrink-0 text-warning" aria-label="Opt-out" />}
                    </span>
                    <span className="block truncate text-xs text-muted-foreground">
                        {[formatDocument(client.documento), client.nomeFantasia].filter(Boolean).join(" · ") || "—"}
                    </span>
                </span>
                <span className="min-w-0 truncate text-xs text-muted-foreground">
                    {showBranch && (client.filialNome ?? "—")}
                    <span className="block truncate">{[client.cidade, client.uf].filter(Boolean).join(" / ") || (showBranch ? "" : "—")}</span>
                </span>
                <span className="min-w-0 truncate text-xs">{client.vendedorNome ?? <span className="text-muted-foreground">{clientSellerLabel(client)}</span>}</span>
                <span className="min-w-0 truncate text-xs">
                    {client.contatoPrincipal ? (
                        <>
                            <span className="block truncate">{client.contatoPrincipal.nome}</span>
                            {client.contatoPrincipal.celular ? (
                                <ContactPhone celular={client.contatoPrincipal.celular} whatsappValido={client.contatoPrincipal.whatsappValido} />
                            ) : (
                                client.contatoPrincipal.telefone && <LandlinePhone telefone={client.contatoPrincipal.telefone} />
                            )}
                        </>
                    ) : (
                        <span className="text-muted-foreground">Sem contato</span>
                    )}
                </span>
                {showPurchases && (
                    <span className="min-w-0 truncate text-xs">
                        <LastPurchase client={client} />
                    </span>
                )}
                <span className="min-w-0 truncate text-xs">
                    <ImportanceBadge importancia={client.importancia} />
                </span>
                {showClass && (
                    <span className="min-w-0 truncate text-xs">
                        <ClassificadorClassBadge classe={client.classificador?.classe ?? null} nota={client.classificador?.nota} size="sm" />
                    </span>
                )}
                {fieldColumns.map((def) => {
                    const text = formatCustomFieldValue(def, client.campos[def.chave])
                    return (
                        <span key={def.chave} className="min-w-0 truncate text-xs">
                            {text ? <CustomFieldText def={def} value={client.campos[def.chave]} text={text} className="pointer-events-auto relative z-10" /> : <span className="text-muted-foreground">—</span>}
                        </span>
                    )
                })}
            </div>
        </div>
    )
}

/**
 * Lista de clientes com rolagem infinita; acima de 50 itens usa virtualização (TanStack
 * Virtual) para manter a rolagem leve.
 */
export function ClientTable({ items, hasMore, isFetchingMore, onLoadMore, onOpen, showBranch = true, showPurchases = false, fieldColumns = [], showClass = false, selection = null }: ClientTableProps) {
    const ids = items.map((client) => client.id)
    const header = (
        <div style={{ gridTemplateColumns: gridColumns(showPurchases, fieldColumns.length, showClass) }} className={cn(GRID_BASE, "min-w-0 flex-1 py-3")}>
            <span className={TH}>Cliente</span>
            <span className={TH}>{showBranch ? "Filial" : "Localidade"}</span>
            <span className={TH}>Vendedor</span>
            <span className={TH}>Contato principal</span>
            {showPurchases && <span className={TH}>Última compra</span>}
            <span className={TH}>Importância</span>
            {showClass && <span className={TH}>Classe</span>}
            {fieldColumns.map((def) => (
                <span key={def.chave} className={cn(TH, "truncate")} title={def.rotulo}>
                    {def.rotulo}
                </span>
            ))}
        </div>
    )
    const row = (client: ClientListItemDto) => <Row client={client} onOpen={() => onOpen(client)} showBranch={showBranch} showPurchases={showPurchases} fieldColumns={fieldColumns} showClass={showClass} />
    return (
        <div className="overflow-x-auto">
            <div style={{ minWidth: (showPurchases ? 960 : 860) + (showClass ? 120 : 0) + fieldColumns.length * 140 + (selection ? 40 : 0) }}>
                <div className="flex border-b">
                    {selection && (
                        <span className={SELECT_CELL}>
                            <SelectionCheckbox checked={selection.stateOf(ids)} onToggle={() => selection.setMany(ids, selection.stateOf(ids) !== true)} label="Selecionar os clientes carregados" />
                        </span>
                    )}
                    {header}
                </div>
                <InfiniteRowList
                    items={items}
                    getKey={(client) => client.id}
                    rowHeight={ROW_HEIGHT}
                    hasMore={hasMore}
                    isFetchingMore={isFetchingMore}
                    onLoadMore={onLoadMore}
                    loadingMoreText="Carregando mais clientes..."
                    data-testid="client-table-scroll"
                    renderRow={(client) =>
                        selection ? (
                            <div className={cn("flex h-full", selection.isSelected(client.id) && "bg-primary/5")}>
                                <span className={cn(SELECT_CELL, "border-b")}>
                                    <SelectionCheckbox checked={selection.isSelected(client.id)} onToggle={(event) => selection.toggle(client.id, { shift: event.shiftKey, ordered: ids })} label={`Selecionar ${client.razaoSocial}`} />
                                </span>
                                <div className="min-w-0 flex-1">{row(client)}</div>
                            </div>
                        ) : (
                            row(client)
                        )
                    }
                />
            </div>
        </div>
    )
}
