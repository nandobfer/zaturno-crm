"use client"

import { Icon } from "@/components/zaturno/icons/icon"
import type { IconName } from "@/components/zaturno/icons/registry"
import { cn } from "@/lib/zaturno/utils"
import type { FunnelColumnIcon } from "../../board"

/**
 * Rótulos em português dos ícones que uma coluna do funil pode usar (ZC-29). Só ícones do registro
 * aprovado do Design System; a chave gravada no banco é o nome do registro.
 */
export const FUNNEL_COLUMN_ICON_LABEL: Record<FunnelColumnIcon, string> = {
    star: "Destaque",
    heart: "Interesse",
    megaphone: "Divulgação",
    clock: "Aguardando",
    eye: "Acompanhando",
    search: "Busca",
    "message-square": "Mensagem",
    users: "Equipe",
    user: "Pessoa",
    "user-check": "Cliente",
    contact: "Contato",
    check: "Marcado",
    "circle-check": "Concluído",
    "circle-alert": "Atenção",
    "triangle-alert": "Alerta",
    "circle-x": "Encerrado",
    ban: "Bloqueado",
    "archive-restore": "Arquivado",
    "shield-check": "Confiável",
    handshake: "Negociação",
    "hand-coins": "Proposta",
    tag: "Oferta",
    package: "Produto",
    truck: "Entrega",
    "calendar-days": "Agenda",
    "clipboard-list": "Lista",
    "list-checks": "Etapas",
    funnel: "Funil",
    activity: "Movimento",
    "trending-up": "Crescimento",
    sparkles: "Destaque com IA",
    mail: "Mensagem recebida",
}

/** Ícone de uma coluna, do registro do Design System. */
export function FunnelColumnGlyph({ icon, className }: { icon: FunnelColumnIcon; className?: string }) {
    return <Icon name={icon as IconName} className={cn("shrink-0", className)} />
}
