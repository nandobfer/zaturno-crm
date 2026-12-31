"use client"

import { format } from "date-fns"
import { ptBR } from "date-fns/locale"
import { History } from "lucide-react"
import { motion } from "framer-motion"
import { ExpandableList } from "@/components/crm/expandable-list"
import { Skeleton } from "@/components/zaturno/skeleton"
import { listItem } from "@/components/motion/presets"
import type { LeadEventPath } from "@/features/funnel/constants"
import { labelOf, type FunnelBoardDto } from "@/features/funnel/board"
import { useFunnelBoard } from "@/features/funnel/hooks/useFunnelBoard"
import { useLeadEvents } from "@/features/funnel/hooks/useFunnel"
import type { LeadEventDto } from "@/features/funnel/types"
import { useCompanyMembers } from "@/features/companies/hooks/useCompanyDirectory"

const PATH: Record<LeadEventPath, string> = {
    arrastar: "arrastando o card",
    card: "pelo card",
    lote: "em lote",
    rodizio: "por rodízio",
    automatico: "automaticamente",
    importacao: "por importação",
    inbound: "por mensagem recebida",
    manual: "manualmente",
    vinculo: "ao vincular o cliente",
    campanha: "pelo envio de campanha",
    atendimento: "pelo atendimento (assumir ou devolver conversa)",
    garimpeiro: "pelo Agente Garimpeiro",
    formulario: "por formulário do site",
    meta_lead_ads: "por formulário da Meta",
}

function describe(event: LeadEventDto, names: Map<string, string>, board?: FunnelBoardDto): string {
    const stage = (value: string | null) => (value ? labelOf(board, value) : "—")
    const person = (value: string | null) => (value ? (names.get(value) ?? "usuário removido") : "sem responsável")
    switch (event.tipo) {
        case "etapa":
            return `Etapa: ${stage(event.de)} → ${stage(event.para)}`
        case "reabertura":
            return `Reaberto: ${stage(event.de)} → ${stage(event.para)}`
        case "responsavel":
            return `Responsável: ${person(event.de)} → ${person(event.para)}`
        case "interesse":
            return `Interesse: ${event.de ?? "0"} → ${event.para ?? "0"}`
        case "cotacao":
            return "Cotação criada"
        case "criacao":
            return `Entrou no funil em ${stage(event.para)}`
        case "vinculo":
            return "Contato vinculado ao cliente"
        case "mescla":
            return "Unido ao lead do contato vinculado"
        case "desqualificacao":
            return event.justificativa ? `Desqualificado: ${event.justificativa}` : "Desqualificado"
        default:
            return event.tipo
    }
}

const AUTOMATIC_PATHS: ReadonlySet<LeadEventPath> = new Set(["automatico", "inbound", "vinculo", "campanha", "garimpeiro", "meta_lead_ads"])

const isStageMove = (event: LeadEventDto) => event.tipo === "etapa" || event.tipo === "reabertura"

/** Deixa claro se a mudança de etapa foi automática, manual ou manual com justificativa. */
function MoveKindBadge({ event }: { event: LeadEventDto }) {
    const label = AUTOMATIC_PATHS.has(event.caminho) ? "Automático" : event.justificativa ? "Manual com justificativa" : "Manual"
    return <span className="rounded-full border px-1.5 py-px text-[10px] font-normal text-muted-foreground">{label}</span>
}

/** Faixas do histórico (D5): 5 eventos recolhido; "Ver mais" até 10; acima, rolagem interna. */
const COLLAPSED = 5
const MAX = 10

/** Histórico de etapa, responsável, interesse e cotações do lead: quem, quando, caminho. */
export function HistorySection({ leadId }: { leadId: string | null }) {
    const events = useLeadEvents(leadId)
    const members = useCompanyMembers(Boolean(leadId))
    const { board } = useFunnelBoard()
    if (!leadId) return null
    const names = new Map((members.data ?? []).map((member) => [member.id, member.nome]))

    return (
        <section className="space-y-3 rounded-xl border p-4" aria-labelledby="historico-title">
            <h2 id="historico-title" className="flex items-center gap-2 text-sm font-semibold">
                <History className="h-4 w-4 text-primary" aria-hidden /> Histórico
            </h2>
            {events.isLoading ? (
                <Skeleton shape="rect" height="5rem" />
            ) : !events.data?.length ? (
                <p className="text-xs text-muted-foreground">Sem movimentações registradas.</p>
            ) : (
                <ExpandableList
                    items={events.data}
                    getKey={(event) => event.id}
                    collapsed={COLLAPSED}
                    max={MAX}
                    label="Histórico do lead"
                    listClassName="ml-1 border-l pl-4"
                    renderItem={(event) => (
                        <motion.li variants={listItem} initial="hidden" animate="visible" exit="exit" className="relative text-xs">
                            <span className="absolute -left-[21px] top-1 h-2 w-2 rounded-full bg-primary" aria-hidden />
                            <p className="flex flex-wrap items-center gap-1.5 font-medium">
                                {describe(event, names, board)}
                                {isStageMove(event) && <MoveKindBadge event={event} />}
                            </p>
                            <p className="text-muted-foreground">
                                {format(new Date(event.em), "dd/MM/yyyy HH:mm", { locale: ptBR })} · {event.userNome ?? "Sistema"} · {PATH[event.caminho]}
                            </p>
                            {event.justificativa && <p className="mt-0.5 whitespace-pre-line italic text-foreground/80">Justificativa: “{event.justificativa}”</p>}
                        </motion.li>
                    )}
                />
            )}
        </section>
    )
}
