"use client"

import { Checkbox } from "@/components/zaturno/checkbox"
import { ErrorMessage } from "@/components/zaturno/field"
import { Skeleton } from "@/components/zaturno/skeleton"
import { META_EVENT_LABELS, META_EVENTS, type MetaEvent } from "../../conversions/destinations/meta-whatsapp/constants"
import type { MetaConnectionOptionsDto } from "../../conversions/destinations/meta-whatsapp/types"

type Mapping = { eventoMeta: MetaEvent; eventoId: string }

const HINTS: Record<MetaEvent, string> = { QualifiedLead: "Entrada em uma coluna do funil", Purchase: "Venda com valor confirmado" }

interface MetaEventMappingProps {
    events: MetaConnectionOptionsDto["eventos"]
    isLoading: boolean
    value: Mapping[]
    onChange: (value: Mapping[]) => void
    error?: string
}

/** Eventos comerciais da empresa ligados a cada evento da Meta; o servidor confere a compatibilidade. */
export function MetaEventMapping({ events, isLoading, value, onChange, error }: MetaEventMappingProps) {
    return (
        <fieldset className="space-y-3">
            <legend className="text-sm font-medium">Eventos enviados</legend>
            {isLoading ? (
                <Skeleton shape="rect" height="5rem" />
            ) : (
                META_EVENTS.map((eventoMeta) => {
                    const choices = events.filter((item) => item.eventoMeta === eventoMeta)
                    return (
                        <div key={eventoMeta} className="space-y-2 rounded-lg border p-3" role="group" aria-label={META_EVENT_LABELS[eventoMeta]}>
                            <p className="text-sm font-medium">
                                {META_EVENT_LABELS[eventoMeta]} <span className="text-xs font-normal text-muted-foreground">· {HINTS[eventoMeta]}</span>
                            </p>
                            {choices.length === 0 ? (
                                <p className="text-xs text-muted-foreground">Nenhum evento compatível. Crie em Configurações › Marketing › Conversões.</p>
                            ) : (
                                choices.map((item) => (
                                    <Checkbox
                                        key={item.id}
                                        label={item.ativo ? item.nome : `${item.nome} (desativado)`}
                                        checked={value.some((mapping) => mapping.eventoId === item.id)}
                                        onCheckedChange={(checked) => onChange(checked === true ? [...value, { eventoMeta, eventoId: item.id }] : value.filter((mapping) => mapping.eventoId !== item.id))}
                                    />
                                ))
                            )}
                        </div>
                    )
                })
            )}
            {error && <ErrorMessage>{error}</ErrorMessage>}
        </fieldset>
    )
}
