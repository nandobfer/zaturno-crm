"use client"

import { useState } from "react"
import { AnimatePresence, motion } from "framer-motion"
import { FlaskConical } from "lucide-react"
import { toast } from "sonner"
import { Alert } from "@/components/zaturno/alert"
import { Button } from "@/components/zaturno/button"
import { Modal } from "@/components/zaturno/modal"
import { Select } from "@/components/zaturno/select"
import { apiErrorMessage } from "@/lib/api"
import { SIMULATION_NOTICE } from "../../conversions/constants"
import type { ConversionEventDto, ConversionSimulationDto } from "../../conversions/types"
import { useSimulateConversion } from "../../hooks/useMarketingConversions"
import { useConversionEvents } from "../../hooks/useMarketingEvents"
import { ConversionStatus, formatMoney, formatWhen, Impediments } from "./ConversionStatus"
import { LeadSearchPicker } from "./LeadSearchPicker"

const reveal = { initial: { opacity: 0, y: 8 }, animate: { opacity: 1, y: 0 }, exit: { opacity: 0 }, transition: { duration: 0.2 } }

/** Prévia sobre registros reais, sem gravar: pela configuração escolhe-se o lead; pela ficha, o evento. */
export function ConversionSimulationDialog({ event, leadId: fixedLead, onClose }: { event?: ConversionEventDto; leadId?: string; onClose: () => void }) {
    const events = useConversionEvents(!event)
    const simulate = useSimulateConversion()
    const [leadId, setLeadId] = useState<string | null>(fixedLead ?? null)
    const [eventoId, setEventoId] = useState(event?.id ?? "")
    const options = (events.data?.eventos ?? []).map((item) => ({ value: item.id, label: item.nome }))
    const run = () => {
        if (leadId && eventoId) simulate.mutate({ leadId, eventoId }, { onError: (error) => toast.error(apiErrorMessage(error, "Não foi possível simular.")) })
    }
    return (
        <Modal
            open
            onOpenChange={(open) => !open && onClose()}
            icon={FlaskConical}
            title={event ? `Simular ${event.nome}` : "Simular conversão"}
            description={`${SIMULATION_NOTICE} Esta prévia também não altera o histórico.`}
            footer={
                <>
                    <Button type="button" onClick={onClose}>
                        Fechar
                    </Button>
                    <Button type="button" appearance="primary" disabled={!leadId || !eventoId} isLoading={simulate.isPending} onClick={run}>
                        Simular
                    </Button>
                </>
            }
        >
            <div className="space-y-4">
                {!fixedLead && (
                    <LeadSearchPicker
                        selectedId={leadId}
                        disabled={simulate.isPending}
                        onPick={(id) => {
                            setLeadId(id)
                            simulate.reset()
                        }}
                    />
                )}
                {!event &&
                    (events.isError ? (
                        <Alert
                            appearance="danger"
                            actions={
                                <Button type="button" appearance="link" onClick={() => void events.refetch()}>
                                    Tentar novamente
                                </Button>
                            }
                        >
                            Não foi possível carregar os eventos.
                        </Alert>
                    ) : events.data && options.length === 0 ? (
                        <Alert appearance="information">Nenhum evento configurado em Configurações › Marketing › Conversões.</Alert>
                    ) : (
                        <Select
                            label="Evento"
                            options={options}
                            value={eventoId}
                            isLoading={events.isLoading}
                            onValueChange={(value) => {
                                setEventoId(value)
                                simulate.reset()
                            }}
                        />
                    ))}
                <AnimatePresence mode="wait">
                    {simulate.data && (
                        <motion.div key={`${simulate.data.evento.id}-${leadId}`} {...reveal} role="status">
                            <SimulationResult result={simulate.data} />
                        </motion.div>
                    )}
                </AnimatePresence>
            </div>
        </Modal>
    )
}

function SimulationResult({ result }: { result: ConversionSimulationDto }) {
    const { fato } = result
    const valor = fato ? formatMoney(fato) : null
    return (
        <div className="space-y-2 rounded-lg border p-3 text-sm">
            <p className="wrap-anywhere">{result.evento.resumo}</p>
            {fato ? (
                <>
                    {result.situacao && <ConversionStatus status={result.situacao} />}
                    <p className="text-xs text-muted-foreground">
                        {fato.origemFato} · {formatWhen(fato.ocorridaEm)}
                        {valor ? ` · ${valor}` : ""}
                    </p>
                    {result.situacao === "pendente" && <p className="text-xs text-muted-foreground">A origem deste lead ainda está sendo associada.</p>}
                    {result.jaRegistrado && <p className="text-xs text-muted-foreground">Este fato já está no histórico e não será contado de novo.</p>}
                    {result.anteriorAoEvento && <p className="text-xs text-muted-foreground">O fato aconteceu fora do período em que a regra atual valia: ele não entra no histórico.</p>}
                    {result.origemPublicitaria && <p className="text-xs text-muted-foreground">Origem publicitária: {result.origemPublicitaria}</p>}
                </>
            ) : (
                <p className="font-medium">Este fato ainda não aconteceu nesta oportunidade.</p>
            )}
            <Impediments items={result.impedimentos} />
        </div>
    )
}
