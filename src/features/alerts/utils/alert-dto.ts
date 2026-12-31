import type { IAlert } from "@/lib/db/models/Alert"
import { ALERT_REF_ACTIONS, ALERT_TYPE_DEFS, IGNORE_REASON_LABELS, type AlertRefKind } from "../constants"
import type { AlertDto } from "../types"

/** Endereço do registro de origem (botão do detalhe). */
export function alertRefHref(slug: string, ref: { id?:string;tipo: AlertRefKind; clientId: string | null }, team = false): string {
    // Tarefa de outra pessoa só aparece na visão Equipe das Tarefas.
    if(ref.tipo==="marketing")return `/${slug}/marketing/diagnostico?periodo=todos&destino=${ref.id}`
    if(ref.tipo==="marketing_config")return `/${slug}/configuracoes/marketing`
    if (ref.tipo === "task") return ref.clientId ? `/${slug}/tarefas?cliente=${ref.clientId}&situacao=todas${team ? "&visao=equipe" : ""}` : `/${slug}/tarefas${team ? "?visao=equipe" : ""}`
    if (ref.tipo === "client") return ref.clientId ? `/${slug}/clientes/${ref.clientId}` : `/${slug}/clientes`
    if (ref.tipo === "whatsapp_costs") return `/${slug}/configuracoes/whatsapp/custos`
    // Lead e proposta: a ficha do cliente no funil (onde ficam as propostas).
    return ref.clientId ? `/${slug}/funil/${ref.clientId}` : `/${slug}/funil`
}

const iso = (value: Date | string | null | undefined) => (value ? new Date(value).toISOString() : null)

/** `viewerId`: quem vê (o link da tarefa de outra pessoa abre a visão Equipe). */
export function toAlertDto(alert: IAlert, slug: string, names: Map<string, string>, viewerId: string): AlertDto {
    const def = ALERT_TYPE_DEFS[alert.tipo]
    const responsavelId = alert.responsavelId ? String(alert.responsavelId) : null
    const clientId = alert.ref?.clientId ? String(alert.ref.clientId) : null
    return {
        id: String(alert._id),
        tipo: alert.tipo,
        tipoLabel: def.label,
        status: alert.status,
        faixa: alert.faixa,
        titulo: alert.titulo,
        porque: alert.porque,
        fechaQuando: def.fechaQuando ?? "",
        fechaTitulo: "Fecha sozinho quando",
        ignoravel: def.ignoravel !== false,
        responsavelId,
        responsavelNome: responsavelId ? (names.get(responsavelId) ?? "Usuário removido") : null,
        problemaDesde: iso(alert.problemaDesde)!,
        abertoEm: iso(alert.abertoEm)!,
        fechadoEm: iso(alert.fechadoEm),
        fechamento: alert.fechamento
            ? {
                  porNome: alert.fechamento.porNome,
                  em: iso(alert.fechamento.em)!,
                  motivo: alert.fechamento.motivo ?? null,
                  motivoLabel: alert.fechamento.motivo ? IGNORE_REASON_LABELS[alert.fechamento.motivo] : null,
                  detalhe: alert.fechamento.detalhe ?? null,
                  emLote: alert.fechamento.emLote === true,
              }
            : null,
        ref: { tipo: alert.ref.tipo, acao: ALERT_REF_ACTIONS[alert.ref.tipo], href: alertRefHref(slug, { id:String(alert.ref.id),tipo: alert.ref.tipo, clientId }, responsavelId !== viewerId) },
        historico: [...(alert.historico ?? [])].reverse().map((entry) => ({
            tipo: entry.tipo,
            em: iso(entry.em)!,
            porNome: entry.porNome,
            motivoLabel: entry.motivo ? IGNORE_REASON_LABELS[entry.motivo] : null,
            detalhe: entry.detalhe ?? null,
            emLote: entry.emLote === true,
        })),
    }
}
