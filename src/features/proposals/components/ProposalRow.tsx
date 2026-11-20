"use client"

import { format } from "date-fns"
import { ptBR } from "date-fns/locale"
import { motion } from "framer-motion"
import { CheckCircle2, Download, ExternalLink, MoreHorizontal, RefreshCw, RotateCw, Send, Undo2, XCircle } from "lucide-react"
import { Button } from "@/components/ui/button"
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuSeparator, DropdownMenuTrigger } from "@/components/ui/dropdown-menu"
import { listItem } from "@/components/motion/presets"
import type { ProposalDto } from "../types"
import type { ProposalRowActions } from "../utils/proposal-actions"
import { inGender } from "../constants"
import { brl } from "../utils/proposal-text"
import { ProposalBadges } from "./ProposalBadges"

export interface ProposalRowHandlers {
    onOpenPdf: () => void
    onDownloadPdf: () => void
    onSend: () => void
    onRegenerate: () => void
    onApprove: () => void
    onReject: () => void
    onUndo: () => void
}

const when = (value: string) => format(new Date(value), "dd/MM/yyyy HH:mm", { locale: ptBR })

/**
 * Uma versão de proposta na ficha (TEL-003): título da categoria, número, selos, modelo, total,
 * validade, último envio, a linha do resultado (quem, quando, motivo) e as ações.
 */
export function ProposalRow({ proposal, actions, handlers }: { proposal: ProposalDto; actions: ProposalRowActions; handlers: ProposalRowHandlers }) {
    const lastSend = proposal.envios[proposal.envios.length - 1]
    const muted = proposal.substituida || proposal.cancelada
    const { titulo, artigo } = proposal.categoria
    const g = (feminine: string) => inGender(feminine, artigo)
    const resultActions = actions.approve || actions.reject || actions.undo
    return (
        <motion.li variants={listItem} initial="hidden" animate="visible" exit="exit" className={muted ? "space-y-2 rounded-lg border border-dashed p-3 text-sm opacity-80" : "space-y-2 rounded-lg border p-3 text-sm"}>
            <div className="flex flex-wrap items-center gap-2">
                <strong>
                    {titulo} <span className="font-mono">nº {proposal.numero} · v{proposal.versao}</span>
                </strong>
                <ProposalBadges proposal={proposal} />
                <span className="ml-auto font-mono font-semibold">{brl(proposal.total)}</span>
                <DropdownMenu>
                    <DropdownMenuTrigger asChild>
                        <Button size="icon" variant="ghost" className="h-8 w-8" aria-label={`Ações de ${titulo} ${proposal.numero} v${proposal.versao}`}>
                            <MoreHorizontal className="h-4 w-4" aria-hidden />
                        </Button>
                    </DropdownMenuTrigger>
                    <DropdownMenuContent align="end">
                        <DropdownMenuItem onSelect={handlers.onOpenPdf}>
                            <ExternalLink className="mr-2 h-4 w-4" aria-hidden /> Abrir PDF
                        </DropdownMenuItem>
                        <DropdownMenuItem onSelect={handlers.onDownloadPdf}>
                            <Download className="mr-2 h-4 w-4" aria-hidden /> Baixar PDF
                        </DropdownMenuItem>
                        {(actions.send || actions.regenerate) && <DropdownMenuSeparator />}
                        {actions.send && (
                            <DropdownMenuItem onSelect={handlers.onSend}>
                                <Send className="mr-2 h-4 w-4" aria-hidden /> Enviar
                            </DropdownMenuItem>
                        )}
                        {actions.regenerate && (
                            <DropdownMenuItem onSelect={handlers.onRegenerate}>
                                <RefreshCw className="mr-2 h-4 w-4" aria-hidden /> Gerar nova versão
                            </DropdownMenuItem>
                        )}
                        {resultActions && <DropdownMenuSeparator />}
                        {actions.approve && (
                            <DropdownMenuItem onSelect={handlers.onApprove}>
                                <CheckCircle2 className="mr-2 h-4 w-4" aria-hidden /> Marcar como {g("aprovada")}
                            </DropdownMenuItem>
                        )}
                        {actions.reject && (
                            <DropdownMenuItem onSelect={handlers.onReject} className="text-destructive focus:text-destructive">
                                <XCircle className="mr-2 h-4 w-4" aria-hidden /> Marcar como {g("reprovada")}
                            </DropdownMenuItem>
                        )}
                        {actions.undo && (
                            <DropdownMenuItem onSelect={handlers.onUndo}>
                                <Undo2 className="mr-2 h-4 w-4" aria-hidden /> Desfazer resultado
                            </DropdownMenuItem>
                        )}
                    </DropdownMenuContent>
                </DropdownMenu>
            </div>
            <p className="text-xs text-muted-foreground">
                {proposal.templateNome} · {g("válida")} até {format(new Date(proposal.validaAte), "dd/MM/yyyy", { locale: ptBR })}
            </p>
            {proposal.resposta.situacao !== "sem_resposta" && (
                <p className="text-xs text-muted-foreground" data-testid="proposal-result">
                    {g(proposal.resposta.situacao === "aprovada" ? "Aprovada" : "Reprovada")}
                    {proposal.resposta.origem === "funil" ? " pelo funil" : ""}
                    {proposal.resposta.por ? ` por ${proposal.resposta.por}` : ""}
                    {proposal.resposta.em ? ` em ${when(proposal.resposta.em)}` : ""}
                    {proposal.resposta.motivo ? ` · ${proposal.resposta.motivo}` : ""}
                </p>
            )}
            <p className="text-xs text-muted-foreground">
                {lastSend
                    ? `Último envio: ${lastSend.contatoNome} · ${when(lastSend.em)}${lastSend.userNome ? ` · por ${lastSend.userNome}` : ""}`
                    : `${g("Gerada")} em ${when(proposal.criadaEm)}${proposal.criadaPor ? ` por ${proposal.criadaPor}` : ""}`}
            </p>
            {proposal.desatualizada && <p className="text-xs text-amber-700 dark:text-amber-300">Cotação alterada depois {artigo === "o" ? "deste documento" : "desta proposta"}. O cliente recebeu valores diferentes da cotação atual.</p>}
            {actions.resend && (
                <div role="alert" className="flex flex-wrap items-center justify-between gap-2 rounded-md bg-destructive/10 px-3 py-2 text-xs text-destructive">
                    <span>
                        Não foi possível enviar {artigo} {titulo.toLowerCase()} nº {proposal.numero} para {lastSend?.contatoNome}. {artigo === "o" ? "O documento continua gerado" : "A proposta continua gerada"}.
                    </span>
                    <Button size="sm" variant="outline" className="h-7" onClick={handlers.onSend}>
                        <RotateCw className="mr-1.5 h-3.5 w-3.5" aria-hidden /> Reenviar
                    </Button>
                </div>
            )}
        </motion.li>
    )
}
