import { format } from "date-fns"
import { AlertTriangle, ArrowRightLeft, BellOff, Bot, BotOff, Brain, FileText, Inbox, Link2, NotebookText, Reply, Undo2, UserCog, MousePointerClick, ShieldQuestion, UserCheck, UserMinus, type LucideIcon } from "lucide-react"
import type { ConversationEventType } from "@/lib/db/models/ConversationEvent"
import { labelOf, type FunnelBoardDto } from "@/features/funnel/board"
import { useFunnelBoard } from "@/features/funnel/hooks/useFunnelBoard"
import { cn } from "@/lib/utils"
import { robotIgnoredLabel } from "@/features/sales-agent/constants"
import type { ConversationEventDto } from "../types"
import { BOLSAO_MOTIVO_LABELS, BOLSAO_MOTIVOS, type BolsaoMotivo } from "../utils/bolsao"

/**
 * Evento de sistema como PÍLULA centralizada — nunca como balão: assumida, devolvida,
 * mudança de etapa, opt-out, clique em botão, falha de envio, consentimento, vínculo, atribuição
 * automática pela regra da carteira, envio ao Bolsão, atribuição/transferência por gestor e
 * resposta de quem não é o responsável.
 */

const STAGE_LABELS: Record<string, string> = {
    prospeccao: "Prospecção",
    lead: "Lead",
    venda_quente: "Venda quente",
    convertido: "Convertido",
    perdido: "Perdido",
    opt_out: "Opt-out",
}

/** Nome da coluna: o do quadro da empresa; sem ele (fora do provedor, coluna removida), o de fábrica. */
const stageLabel = (board: FunnelBoardDto | undefined, key: string) => (board ? labelOf(board, key) : (STAGE_LABELS[key] ?? key))

const CONFIG: Record<ConversationEventType, { icon: LucideIcon; tone: string }> = {
    assumida: { icon: UserCheck, tone: "text-wa-text" },
    devolvida: { icon: UserMinus, tone: "text-wa-text" },
    etapa: { icon: ArrowRightLeft, tone: "text-wa-text" },
    opt_out: { icon: BellOff, tone: "text-warning bg-warning" },
    botao: { icon: MousePointerClick, tone: "text-wa-text" },
    falha_envio: { icon: AlertTriangle, tone: "text-danger bg-danger" },
    consentimento: { icon: ShieldQuestion, tone: "text-warning bg-warning" },
    vinculada: { icon: Link2, tone: "text-wa-text" },
    atribuida_auto: { icon: UserCog, tone: "text-wa-text" },
    bolsao: { icon: Inbox, tone: "text-discovery bg-discovery" },
    atribuida: { icon: UserCheck, tone: "text-wa-text" },
    transferida: { icon: ArrowRightLeft, tone: "text-wa-text" },
    agente_inicio: { icon: Bot, tone: "text-information bg-information" },
    agente_passagem: { icon: Bot, tone: "text-information bg-information" },
    agente_encerrado: { icon: BotOff, tone: "text-information bg-information" },
    agente_resumo: { icon: NotebookText, tone: "text-information bg-information" },
    agente_memoria: { icon: Brain, tone: "text-information bg-information" },
    agente_devolvida: { icon: Undo2, tone: "text-information bg-information" },
    agente_cotacao: { icon: FileText, tone: "text-information bg-information" },
    agente_robo: { icon: BotOff, tone: "text-wa-text" },
    resposta_outro: { icon: Reply, tone: "text-wa-text" },
}

const motivoLabel = (value: unknown) => ((BOLSAO_MOTIVOS as readonly unknown[]).includes(value) ? BOLSAO_MOTIVO_LABELS[value as BolsaoMotivo] : null)

const text = (value: unknown) => (typeof value === "string" && value.trim() ? value : null)

export function eventLabel(event: Pick<ConversationEventDto, "tipo" | "dados" | "userNome">, board?: FunnelBoardDto): string {
    const who = event.userNome
    switch (event.tipo) {
        case "assumida":
            if (event.dados.doBolsao) return who ? `${who} assumiu a conversa do Bolsão` : "Conversa assumida do Bolsão"
            return who ? `${who} assumiu a conversa` : "Conversa assumida"
        case "atribuida_auto": {
            const nome = text(event.dados.responsavelNome) ?? "vendedor"
            return `Atribuída automaticamente a ${nome} (${event.dados.motivo === "rodizio" ? "rodízio da campanha" : "vendedor da carteira"})`
        }
        case "bolsao": {
            const motivo = motivoLabel(event.dados.motivo)
            return motivo ? `Enviada ao Bolsão · ${motivo}` : "Enviada ao Bolsão"
        }
        case "atribuida": {
            const para = text(event.dados.responsavelNome) ?? "vendedor"
            return `Conversa atribuída a ${para}${who ? ` por ${who}` : ""}${event.dados.doBolsao ? " (do Bolsão)" : ""}`
        }
        case "transferida": {
            const de = text(event.dados.deNome) ?? "outro vendedor"
            const para = text(event.dados.paraNome) ?? "outro vendedor"
            return `Conversa transferida de ${de} para ${para}${who ? ` por ${who}` : ""}`
        }
        case "devolvida":
            // Reserva da conversa da campanha vencida sem resposta da vendedora (issue #245).
            if (event.dados.motivo === "reserva_vencida") return "Reserva vencida: a conversa voltou para a fila"
            return who ? `${who} devolveu a conversa para a fila` : "Conversa devolvida para a fila"
        case "etapa": {
            const to = text(event.dados.para)
            return to ? `Etapa alterada para ${stageLabel(board, to)}` : "Etapa do lead alterada"
        }
        case "opt_out":
            return event.dados.motivo === "manual" ? `Opt-out registrado${who ? ` por ${who}` : ""}` : "Cliente pediu para não receber mensagens (opt-out)"
        case "botao":
            return text(event.dados.texto) ? `Cliente escolheu "${text(event.dados.texto)}"` : "Cliente escolheu uma opção"
        case "falha_envio":
            return text(event.dados.motivo) ? `Falha no envio: ${text(event.dados.motivo)}` : "Falha no envio da mensagem"
        case "consentimento":
            return "Cliente questionou a origem do contato e foi descadastrado"
        case "vinculada":
            return text(event.dados.razaoSocial) ? `Contato vinculado a ${text(event.dados.razaoSocial)}` : "Contato vinculado a um cliente"
        case "agente_inicio":
            return `${text(event.dados.agenteNome) ?? "Agente"} começou a atender${event.dados.grupo === "controle" ? " (grupo de controle)" : ""}`
        case "agente_passagem":
            return `Agente passou para ${text(event.dados.destino) ?? "o Bolsão"} · ${text(event.dados.motivo) ?? "passagem"}`
        case "agente_encerrado":
            return `Atendimento do agente encerrado · ${text(event.dados.motivo) ?? "encerrado"}`
        case "agente_resumo":
            return "Resumo do agente"
        case "agente_memoria": {
            const acao = event.dados.acao === "atualizada" ? "Memória atualizada" : event.dados.acao === "removida" ? "Memória removida" : "Nova memória"
            return text(event.dados.resumo) ? `${acao} · ${text(event.dados.resumo)}` : acao
        }
        case "agente_devolvida":
            return who ? `${who} devolveu a conversa ao agente` : "Conversa devolvida ao agente"
        case "agente_cotacao":
            return `${text(event.dados.agenteNome) ?? "Agente"} enviou a cotação${text(event.dados.codigo) ? ` ${text(event.dados.codigo)}` : ""}`
        case "agente_robo":
            return robotIgnoredLabel(text(event.dados.motivo))
        case "resposta_outro": {
            const perfil = text(event.dados.perfilNome)
            const nome = who ?? "Outra pessoa"
            return `${nome}${perfil ? ` (${perfil})` : ""} respondeu nesta conversa`
        }
        default:
            return "Evento da conversa"
    }
}

export function EventPill({ event }: { event: ConversationEventDto }) {
    const { icon: Icon, tone } = CONFIG[event.tipo] ?? CONFIG.assumida
    const { board } = useFunnelBoard()
    return (
        <div className="my-1.5 flex justify-center" data-event={event.tipo}>
            <span className={cn("inline-flex max-w-[85%] items-center gap-1.5 rounded-full bg-wa-panel px-3 py-1 text-[11px] shadow-[0_1px_0.5px_rgba(11,20,26,0.13)]", tone)}>
                <Icon className="h-3 w-3 shrink-0" aria-hidden />
                <span className="min-w-0 truncate">{eventLabel(event, board)}</span>
                <span className="ml-1 tabular-nums opacity-60">{format(new Date(event.em), "HH:mm")}</span>
            </span>
        </div>
    )
}
