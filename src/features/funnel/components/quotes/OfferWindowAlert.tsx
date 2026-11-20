"use client"

import { motion, useReducedMotion } from "framer-motion"
import { AlertTriangle, CalendarClock, Pencil, RefreshCw } from "lucide-react"
import { Alert, AlertDescription } from "@/components/ui/alert"
import { Button } from "@/components/ui/button"
import { DURATION } from "@/components/motion/presets"
import type { QuoteDto } from "../../types"
import { maxDaysUntil } from "../../utils/offer-window"

export interface OfferWindowAlertProps {
    quote: Pick<QuoteDto, "itens" | "ofertaValidaAte" | "ofertasEncerradas">
    /** Prazo/validade escolhido (dias); `null` = sem prazo. */
    dias?: number | null
    documento: "proposta" | "cotação"
    onReprice?: () => void
    onEditQuote?: () => void
    onAdjustDays?: (dias: number) => void
    /** Mensagem do servidor (422), quando o bloqueio veio da API. */
    serverMessage?: string | null
}

const brDate = (value: string) => new Intl.DateTimeFormat("pt-BR", { timeZone: "America/Sao_Paulo" }).format(new Date(value))

/** Prazo máximo (dias) pelas ofertas da cotação; `null` = sem oferta com fim. */
export function quoteMaxDays(quote: Pick<QuoteDto, "ofertaValidaAte">, now = new Date()): number | null {
    return quote.ofertaValidaAte ? maxDaysUntil(new Date(quote.ofertaValidaAte), now) : null
}

/**
 * Aviso da janela das ofertas (D3): a cotação e a proposta só valem até o fim da oferta mais
 * próxima. Oferta encerrada ou prazo além do fim bloqueiam gerar e enviar, e o aviso oferece as
 * saídas: atualizar o preço, remover o produto (editar a cotação) ou reduzir o prazo.
 */
export function OfferWindowAlert({ quote, dias = null, documento, onReprice, onEditQuote, onAdjustDays, serverMessage }: OfferWindowAlertProps) {
    const reduced = useReducedMotion()
    const ended = quote.itens.filter((item) => item.ofertaEncerrada)
    const maxDias = quoteMaxDays(quote)
    const exceeds = ended.length === 0 && dias !== null && maxDias !== null && dias > maxDias
    if (ended.length === 0 && !exceeds && !serverMessage) return null

    const prazo = documento === "proposta" ? "A validade máxima desta proposta" : "O prazo máximo desta cotação"
    const message =
        serverMessage ??
        (ended.length > 0
            ? `${ended.length > 1 ? "As ofertas destes itens terminaram" : "A oferta deste item terminou"}: ${ended.map((item) => `${item.descricao} (${item.ofertaNome ?? "oferta"})`).join(", ")}. Atualize o preço ou remova o produto para continuar.`
            : maxDias! < 1
              ? "Uma oferta desta cotação termina hoje. Atualize o preço ou remova o produto para continuar."
              : `${prazo} é de ${maxDias} ${maxDias === 1 ? "dia" : "dias"} (até ${brDate(quote.ofertaValidaAte!)}), quando termina a oferta mais próxima. Reduza o prazo, atualize o preço ou remova o produto.`)

    return (
        <motion.div initial={{ opacity: 0, y: -4 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: reduced ? 0 : DURATION.base }}>
            <Alert variant="warning" role="alert" data-testid="offer-window-alert">
                <AlertTriangle className="h-4 w-4" aria-hidden />
                <AlertDescription className="space-y-2 text-xs">
                    <p>{message}</p>
                    <div className="flex flex-wrap gap-1.5">
                        {onReprice && (
                            <Button type="button" size="sm" variant="outline" className="h-7" onClick={onReprice}>
                                <RefreshCw className="mr-1.5 h-3.5 w-3.5" aria-hidden /> Atualizar preços
                            </Button>
                        )}
                        {onEditQuote && (
                            <Button type="button" size="sm" variant="outline" className="h-7" onClick={onEditQuote}>
                                <Pencil className="mr-1.5 h-3.5 w-3.5" aria-hidden /> Remover produto
                            </Button>
                        )}
                        {onAdjustDays && maxDias !== null && maxDias >= 1 && ended.length === 0 && (
                            <Button type="button" size="sm" variant="outline" className="h-7" onClick={() => onAdjustDays(maxDias)}>
                                <CalendarClock className="mr-1.5 h-3.5 w-3.5" aria-hidden /> Ajustar para {maxDias} {maxDias === 1 ? "dia" : "dias"}
                            </Button>
                        )}
                    </div>
                </AlertDescription>
            </Alert>
        </motion.div>
    )
}
