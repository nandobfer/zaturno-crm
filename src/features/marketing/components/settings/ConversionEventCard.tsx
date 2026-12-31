"use client"

import { format } from "date-fns"
import { ptBR } from "date-fns/locale"
import { FlaskConical, History, Pencil, Power } from "lucide-react"
import { Alert } from "@/components/zaturno/alert"
import { Button } from "@/components/zaturno/button"
import { Lozenge } from "@/components/zaturno/lozenge"
import { DEFINITION_STATUS_LABELS, type DefinitionStatus } from "../../conversions/constants"
import type { ConversionEventDto } from "../../conversions/types"

const APPEARANCE = { ativo: "success", desativado: "neutral", atencao: "warning", indisponivel: "neutral" } as const satisfies Record<DefinitionStatus, string>

interface ConversionEventCardProps {
    event: ConversionEventDto
    canConfigure: boolean
    canSimulate: boolean
    onEdit: () => void
    onVersions: () => void
    onToggle: () => void
    onSimulate: () => void
}

export function ConversionEventCard({ event, canConfigure, canSimulate, onEdit, onVersions, onToggle, onSimulate }: ConversionEventCardProps) {
    return (
        <article className="space-y-3 rounded-lg border p-4" aria-label={event.nome}>
            <div className="flex flex-wrap items-start justify-between gap-2">
                <div className="min-w-0 space-y-1">
                    <h3 className="text-sm font-semibold wrap-anywhere">{event.nome}</h3>
                    {event.descricao && <p className="text-xs text-muted-foreground wrap-anywhere">{event.descricao}</p>}
                </div>
                <Lozenge appearance={APPEARANCE[event.situacao]}>{DEFINITION_STATUS_LABELS[event.situacao]}</Lozenge>
            </div>
            <p className="text-sm wrap-anywhere">{event.resumo}</p>
            {event.situacao === "atencao" && event.problema && (
                <Alert
                    appearance="warning"
                    actions={
                        canConfigure ? (
                            <Button type="button" appearance="link" onClick={onEdit}>
                                Corrigir mapeamento
                            </Button>
                        ) : undefined
                    }
                >
                    {event.problema}
                </Alert>
            )}
            <div className="flex flex-wrap items-center justify-between gap-2">
                <p className="text-xs text-muted-foreground">
                    Versão {event.versao} · alterado em {format(new Date(event.atualizadoEm), "dd/MM/yyyy HH:mm", { locale: ptBR })}
                    {event.atualizadoPorNome ? ` por ${event.atualizadoPorNome}` : ""}
                </p>
                <div className="flex flex-wrap gap-1">
                    {canSimulate && (
                        <Button type="button" size="sm" appearance="subtle" iconBefore={FlaskConical} onClick={onSimulate}>
                            Simular
                        </Button>
                    )}
                    <Button type="button" size="sm" appearance="subtle" iconBefore={History} onClick={onVersions}>
                        Histórico
                    </Button>
                    {canConfigure && (
                        <>
                            <Button type="button" size="sm" appearance="subtle" iconBefore={Pencil} onClick={onEdit}>
                                Editar
                            </Button>
                            <Button type="button" size="sm" appearance="subtle" iconBefore={Power} onClick={onToggle}>
                                {event.ativo ? "Desativar" : "Ativar"}
                            </Button>
                        </>
                    )}
                </div>
            </div>
        </article>
    )
}
