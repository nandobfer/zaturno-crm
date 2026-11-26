"use client"

import { useRef } from "react"
import { motion, useReducedMotion } from "framer-motion"
import { useVirtualizer } from "@tanstack/react-virtual"
import { ArrowUpRight, CheckCircle2, Reply } from "lucide-react"
import { cn } from "@/lib/utils"
import { useFunnelBoard } from "@/features/funnel/hooks/useFunnelBoard"
import { formatDocument } from "@/features/clients/utils/document"
import { formatValue } from "@/features/dashboard/utils/format"
import type { VolumeIndicatorRef } from "@/features/dashboard/types"
import type { CampaignClientDto } from "../../types"
import { NOT_CONTACTED_REASON_LABEL } from "../../utils/recipient-contact"
import { INDICATION_LABELS } from "@/features/classificador/constants"
import { ClassificadorClassBadge } from "@/features/classificador/components/ClassificadorBadges"

const ROW_HEIGHT = 60
const VIRTUALIZE_ABOVE = 50
const TH = "text-xs font-bold uppercase tracking-wider text-muted-foreground"
const PENDING_REASONS = new Set(["fila", "aguardando_entrega"])

const columns = (indicators: number, classificador = false) =>
    [
        "minmax(0,1.6fr)",
        "minmax(0,0.9fr)",
        "minmax(0,1fr)",
        "minmax(0,1.3fr)",
        ...(classificador ? ["minmax(0,1.2fr)"] : []),
        "minmax(0,0.9fr)",
        "minmax(0,0.8fr)",
        ...Array.from({ length: indicators }, () => "minmax(0,0.7fr)"),
        "32px",
    ].join(" ")

/** Classe e motivo do Classificador congelados na aprovação. */
function Classificador({ client }: { client: CampaignClientDto }) {
    const info = client.classificador
    return (
        <span className="flex min-w-0 flex-col items-start gap-0.5">
            <ClassificadorClassBadge classe={info?.classe ?? null} nota={info?.nota} size="sm" />
            <span className="truncate text-[11px] text-muted-foreground">{info?.motivo ? INDICATION_LABELS[info.motivo] : "Não indicado"}</span>
        </span>
    )
}

function Contact({ client }: { client: CampaignClientDto }) {
    if (client.contatado) {
        return (
            <span className="flex flex-col gap-0.5 text-xs text-success">
                <span className="flex items-center gap-1">
                    <CheckCircle2 className="h-3.5 w-3.5" aria-hidden /> Entregue
                </span>
                {client.respondeu && (
                    <span className="flex items-center gap-1 text-muted-foreground">
                        <Reply className="h-3 w-3" aria-hidden /> Respondeu
                    </span>
                )}
            </span>
        )
    }
    const motivo = client.motivo ?? "outros"
    return <span className={cn("text-xs", PENDING_REASONS.has(motivo) ? "text-muted-foreground" : "text-danger")}>{NOT_CONTACTED_REASON_LABEL[motivo]}</span>
}

function Row({ client, indicators, onOpen, showClassificador }: { client: CampaignClientDto; indicators: VolumeIndicatorRef[]; onOpen: () => void; showClassificador: boolean }) {
    const { labelOf, colorOf } = useFunnelBoard()
    return (
        <div className="grid h-full items-center gap-3 border-b px-3 text-sm transition-colors hover:bg-muted/50" style={{ gridTemplateColumns: columns(indicators.length, showClassificador) }}>
            <span className="min-w-0">
                <span className="block truncate font-medium">{client.razaoSocial}</span>
                <span className="block truncate font-mono text-[11px] text-muted-foreground">
                    {[formatDocument(client.documento), client.nomeFantasia].filter(Boolean).join(" · ") || "—"}
                </span>
            </span>
            <span className="truncate text-xs">{client.filial?.nome ?? <span className="text-muted-foreground">—</span>}</span>
            <span className={cn("truncate text-xs", !client.vendedor && "italic text-muted-foreground")}>{client.vendedor?.nome ?? "Sem responsável"}</span>
            <Contact client={client} />
            {showClassificador && <Classificador client={client} />}
            <span className="text-xs">
                {client.etapa ? (
                    <span className="inline-flex items-center gap-1.5">
                        <span className="h-2 w-2 rounded-full" style={{ backgroundColor: colorOf(client.etapa) }} aria-hidden />
                        {labelOf(client.etapa)}
                    </span>
                ) : (
                    <span className="text-muted-foreground">—</span>
                )}
            </span>
            <span className="text-right font-mono text-xs tabular-nums">{client.convertido ? formatValue(client.valor, "brl") : "—"}</span>
            {indicators.map((indicator) => (
                <span key={indicator.id} className="text-right font-mono text-xs tabular-nums">
                    {client.convertido && client.volumes[indicator.id] ? formatValue(client.volumes[indicator.id]!, "quantity") : "—"}
                </span>
            ))}
            <button type="button" onClick={onOpen} className="grid h-8 w-8 place-items-center rounded-md transition-colors hover:bg-accent focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring" aria-label={`Abrir a ficha de ${client.razaoSocial}`} title="Abrir ficha">
                <ArrowUpRight className="h-4 w-4" aria-hidden />
            </button>
        </div>
    )
}

/** Um cliente por linha; acima de 50 linhas usa virtualização (TanStack Virtual). */
export function CampaignClientsTable({ clients, indicators, onOpen, showClassificador = false }: { clients: CampaignClientDto[]; indicators: VolumeIndicatorRef[]; onOpen: (clientId: string) => void; showClassificador?: boolean }) {
    const scrollRef = useRef<HTMLDivElement>(null)
    const reduceMotion = useReducedMotion()
    const virtualize = clients.length > VIRTUALIZE_ABOVE
    const virtualizer = useVirtualizer({ count: clients.length, getScrollElement: () => scrollRef.current, estimateSize: () => ROW_HEIGHT, overscan: 8 })

    return (
        <div className="overflow-x-auto">
            <div style={{ minWidth: 860 + (showClassificador ? 140 : 0) + indicators.length * 90 }}>
                <div className="grid items-center gap-3 border-b px-3 py-3" style={{ gridTemplateColumns: columns(indicators.length, showClassificador) }}>
                    <span className={TH}>Cliente</span>
                    <span className={TH}>Filial</span>
                    <span className={TH}>Vendedor</span>
                    <span className={TH}>Contato</span>
                    {showClassificador && <span className={TH}>Classe e motivo</span>}
                    <span className={TH}>Etapa</span>
                    <span className={cn(TH, "text-right")}>Convertido</span>
                    {indicators.map((indicator) => (
                        <span key={indicator.id} className={cn(TH, "truncate text-right")} title={`${indicator.nome} (${indicator.unidade})`}>
                            {indicator.nome}
                        </span>
                    ))}
                    <span aria-hidden />
                </div>
                <div ref={scrollRef} className="max-h-[calc(100vh-22rem)] min-h-[240px] overflow-y-auto" data-testid="campaign-clients-scroll">
                    {virtualize ? (
                        <div style={{ height: virtualizer.getTotalSize(), position: "relative" }}>
                            {virtualizer.getVirtualItems().map((item) => {
                                const client = clients[item.index]!
                                return (
                                    <div key={client.clientId} style={{ position: "absolute", top: 0, left: 0, right: 0, height: ROW_HEIGHT, transform: `translateY(${item.start}px)` }}>
                                        <Row client={client} indicators={indicators} onOpen={() => onOpen(client.clientId)} showClassificador={showClassificador} />
                                    </div>
                                )
                            })}
                        </div>
                    ) : (
                        clients.map((client, index) => (
                            <motion.div
                                key={client.clientId}
                                initial={reduceMotion ? false : { opacity: 0, y: 6 }}
                                animate={{ opacity: 1, y: 0 }}
                                transition={{ duration: 0.2, delay: Math.min(index, 10) * 0.02 }}
                                style={{ height: ROW_HEIGHT }}
                            >
                                <Row client={client} indicators={indicators} onOpen={() => onOpen(client.clientId)} showClassificador={showClassificador} />
                            </motion.div>
                        ))
                    )}
                </div>
            </div>
        </div>
    )
}
