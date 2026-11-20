"use client"

import { format } from "date-fns"
import { ptBR } from "date-fns/locale"
import { motion } from "framer-motion"
import { Ban, Bot, Download, FileSignature, Lock, Pencil, Send } from "lucide-react"
import { Button } from "@/components/ui/button"
import { StatusBadge, type StatusTone } from "@/components/crm/status-badge"
import { listItem } from "@/components/motion/presets"
import { cn } from "@/lib/utils"
import type { QuoteStatus } from "../../constants"
import type { QuoteCreditAlert as QuoteCreditAlertValue, QuoteDto } from "../../types"
import { quoteLabel } from "../../utils/quote-code"
import { OfferWindowAlert } from "./OfferWindowAlert"
import { QuoteCreditAlert } from "./QuoteCreditAlert"
import { QuoteSends, type QuoteSendsHandlers } from "./QuoteSends"

const brl = (value: number) => value.toLocaleString("pt-BR", { style: "currency", currency: "BRL" })
const STATUS: Record<QuoteStatus, { label: string; tone: StatusTone }> = {
    aberta: { label: "Aberta", tone: "brand" },
    aceita: { label: "Aceita", tone: "success" },
    cancelada: { label: "Cancelada", tone: "neutral" },
}

export interface QuoteCardPermissions {
    edit: boolean
    propose: boolean
    send: boolean
}

export interface QuoteCardHandlers extends QuoteSendsHandlers {
    onEdit: () => void
    onCancel: () => void
    onPropose: () => void
    onSend: () => void
    onReprice: () => void
    downloadUrl: string
}

interface QuoteCardProps {
    quote: QuoteDto
    credit: QuoteCreditAlertValue | undefined
    can: QuoteCardPermissions
    /** Lead perdido: só leitura (RN-052); o PDF continua disponível. */
    readOnly: boolean
    handlers: QuoteCardHandlers
}

/**
 * Cotação na ficha (TEL-001): código, situação, itens com oferta, economia, até quando valem os
 * preços de oferta, crédito, envios diretos e ações. Oferta encerrada mostra o aviso com as saídas
 * (D3); lead perdido deixa a cotação só leitura.
 */
export function QuoteCard({ quote, credit, can, readOnly, handlers }: QuoteCardProps) {
    const open = quote.status === "aberta"
    const status = STATUS[quote.status]
    const actionable = open && !readOnly
    const hasItems = quote.itens.length > 0
    return (
        <motion.li variants={listItem} initial="hidden" animate="visible" exit="exit" className="space-y-2 rounded-lg border p-3 text-sm">
            <div className="flex flex-wrap items-center gap-2">
                <strong className="font-mono text-xs">{quoteLabel(quote)}</strong>
                <StatusBadge tone={status.tone}>{status.label}</StatusBadge>
                {quote.montadaPeloAgente && (
                    <span className="inline-flex items-center gap-1 rounded-full bg-sky-100 px-2 py-0.5 text-[11px] font-medium text-sky-800 dark:bg-sky-950/60 dark:text-sky-200">
                        <Bot className="h-3 w-3" aria-hidden /> Montada pelo agente
                    </span>
                )}
                <span className="text-xs text-muted-foreground">{format(new Date(quote.criadaEm), "dd/MM/yyyy HH:mm", { locale: ptBR })}</span>
                <strong className="ml-auto font-mono">{brl(quote.total)}</strong>
            </div>
            {quote.filialVenda && (
                <p className="text-[11px] text-muted-foreground">
                    Venda por {quote.filialVenda.nome} · preços de {quote.filialVenda.uf === "*" ? "Todas as UFs" : quote.filialVenda.uf}
                </p>
            )}
            <ul className="space-y-0.5 text-xs text-muted-foreground">
                {quote.itens.map((item) => (
                    <li key={item.id} className={cn("flex items-center justify-between gap-2", !item.aceito && "opacity-60")}>
                        <span className="flex min-w-0 items-center gap-1.5">
                            <span className={cn("truncate", !item.aceito && "line-through")}>
                                {item.quantidade.toLocaleString("pt-BR")} {item.unidade} · {item.descricao}
                            </span>
                            {item.ofertaNome && (
                                <StatusBadge tone={item.ofertaEncerrada ? "danger" : "brand"} className="px-1.5 py-0 text-[10px]">
                                    {item.ofertaEncerrada ? `${item.ofertaNome} · encerrada` : item.ofertaNome}
                                </StatusBadge>
                            )}
                            {!item.aceito && <StatusBadge className="px-1.5 py-0 text-[10px]">Não aceito</StatusBadge>}
                        </span>
                        <span className={cn("font-mono", !item.aceito && "line-through")}>{brl(item.subtotal)}</span>
                    </li>
                ))}
            </ul>
            {quote.economia > 0.009 && <p className="text-xs text-emerald-700 dark:text-emerald-300">Economia com ofertas: {brl(quote.economia)}</p>}
            {open && quote.ofertaValidaAte && quote.ofertasEncerradas === 0 && (
                <p className="text-xs text-muted-foreground">Preços de oferta válidos até {format(new Date(quote.ofertaValidaAte), "dd/MM/yyyy", { locale: ptBR })}.</p>
            )}
            {actionable && <OfferWindowAlert quote={quote} documento="cotação" onReprice={can.edit ? handlers.onReprice : undefined} onEditQuote={can.edit ? handlers.onEdit : undefined} />}
            {open && <QuoteCreditAlert alert={credit} compact />}
            {open && readOnly && (
                <p className="flex items-center gap-1.5 text-xs text-muted-foreground">
                    <Lock className="h-3.5 w-3.5" aria-hidden /> Lead perdido: reabra o lead para alterar, enviar ou gerar proposta.
                </p>
            )}
            {quote.alteradaDepoisDoEnvio && open && <p className="text-xs text-amber-700 dark:text-amber-300">Alterada depois do último envio: o cliente recebeu valores diferentes.</p>}
            <QuoteSends quote={quote} canResend={actionable && can.send} handlers={handlers} />
            <div className="flex flex-wrap justify-end gap-1.5 pt-1">
                {can.send && hasItems && (
                    <Button size="sm" variant="ghost" asChild>
                        <a href={handlers.downloadUrl} download>
                            <Download className="mr-1.5 h-3.5 w-3.5" aria-hidden /> Baixar PDF
                        </a>
                    </Button>
                )}
                {actionable && can.send && hasItems && (
                    <Button size="sm" variant="outline" onClick={handlers.onSend}>
                        <Send className="mr-1.5 h-3.5 w-3.5" aria-hidden /> Enviar cotação
                    </Button>
                )}
                {actionable && can.propose && hasItems && (
                    <Button size="sm" variant="outline" onClick={handlers.onPropose}>
                        <FileSignature className="mr-1.5 h-3.5 w-3.5" aria-hidden /> Gerar proposta
                    </Button>
                )}
                {actionable && can.edit && (
                    <>
                        <Button size="sm" variant="ghost" onClick={handlers.onEdit}>
                            <Pencil className="mr-1.5 h-3.5 w-3.5" aria-hidden /> Editar
                        </Button>
                        <Button size="sm" variant="ghost" className="text-destructive hover:text-destructive" onClick={handlers.onCancel}>
                            <Ban className="mr-1.5 h-3.5 w-3.5" aria-hidden /> Cancelar cotação
                        </Button>
                    </>
                )}
            </div>
        </motion.li>
    )
}
