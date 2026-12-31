"use client"

import { useState } from "react"
import { AnimatePresence, motion } from "framer-motion"
import { FORM_GRID } from "@/components/crm/form-grid"
import { Checkbox } from "@/components/zaturno/checkbox"
import { ErrorMessage } from "@/components/zaturno/field"
import { Select } from "@/components/zaturno/select"
import { Skeleton } from "@/components/zaturno/skeleton"
import { TextField } from "@/components/zaturno/text-field"
import { PURCHASE_EVENT, STANDARD_EVENTS } from "../../conversions/destinations/meta-web/constants"
import type { MetaWebOptionsDto } from "../../conversions/destinations/meta-web/types"

type Event = MetaWebOptionsDto["eventos"][number]
type Mapping = { eventoMeta: string; eventoId: string }

const CUSTOM = "personalizado"
const reveal = { initial: { opacity: 0, height: 0 }, animate: { opacity: 1, height: "auto" }, exit: { opacity: 0, height: 0 }, transition: { duration: 0.2 } }

interface MetaWebEventMappingProps {
    events: Event[]
    isLoading: boolean
    value: Mapping[]
    onChange: (value: Mapping[]) => void
    /** Erro da lista inteira. */
    error?: string
    /** Erro do evento naquela posição de `value`. */
    errorAt: (index: number) => string | undefined
}

/** Cada evento comercial da empresa e o evento da Meta que o representa; o servidor confere a compatibilidade. */
export function MetaWebEventMapping({ events, isLoading, value, onChange, error, errorAt }: MetaWebEventMappingProps) {
    return (
        <fieldset className="space-y-3">
            <legend className="text-sm font-medium">Eventos enviados</legend>
            {isLoading ? (
                <Skeleton shape="rect" height="5rem" />
            ) : events.length === 0 ? (
                <p className="text-xs text-muted-foreground">Nenhum evento comercial. Crie em Configurações › Marketing › Conversões.</p>
            ) : (
                events.map((event) => {
                    const index = value.findIndex((item) => item.eventoId === event.id)
                    return (
                        <div key={event.id} className="space-y-3 rounded-lg border p-3" role="group" aria-label={event.nome}>
                            <Checkbox
                                label={event.ativo ? event.nome : `${event.nome} (desativado)`}
                                helperText={event.formulario ? `${event.resumo} Só dos sites escolhidos acima.` : event.resumo}
                                checked={index >= 0}
                                onCheckedChange={(checked) => onChange(checked === true ? [...value, { eventoMeta: event.sugestao, eventoId: event.id }] : value.filter((item) => item.eventoId !== event.id))}
                            />
                            <AnimatePresence initial={false}>
                                {index >= 0 && (
                                    <motion.div {...reveal}>
                                        <MetaEventField event={event} value={value[index]!.eventoMeta} error={errorAt(index)} onChange={(eventoMeta) => onChange(value.map((item, at) => (at === index ? { ...item, eventoMeta } : item)))} />
                                    </motion.div>
                                )}
                            </AnimatePresence>
                        </div>
                    )
                })
            )}
            {error && <ErrorMessage>{error}</ErrorMessage>}
        </fieldset>
    )
}

function MetaEventField({ event, value, error, onChange }: { event: Event; value: string; error?: string; onChange: (value: string) => void }) {
    const names = [...new Set([event.sugestao, ...STANDARD_EVENTS.filter((name) => name !== PURCHASE_EVENT)])]
    const [custom, setCustom] = useState(!names.includes(value))
    if (event.compra) {
        return error ? <ErrorMessage>{error}</ErrorMessage> : <p className="text-xs text-muted-foreground">Enviado como {PURCHASE_EVENT}, com o valor confirmado da venda.</p>
    }
    return (
        <div className={FORM_GRID}>
            <Select
                label="Evento na Meta"
                options={[...names.map((name) => ({ value: name, label: name })), { value: CUSTOM, label: "Evento personalizado" }]}
                value={custom ? CUSTOM : value}
                onValueChange={(next) => {
                    setCustom(next === CUSTOM)
                    onChange(next === CUSTOM ? "" : next)
                }}
                error={custom ? undefined : error}
            />
            {custom && <TextField label="Nome do evento personalizado" isRequired maxLength={50} placeholder="OrcamentoPedido" value={value} onChange={(input) => onChange(input.target.value)} error={error} />}
        </div>
    )
}
