"use client"

import { format } from "date-fns"
import { ptBR } from "date-fns/locale"
import { motion } from "framer-motion"
import { Activity } from "lucide-react"
import { Card } from "@/components/zaturno/card"
import { Lozenge } from "@/components/zaturno/lozenge"
import { cardMotion } from "@/features/integrations/components/detail/draft"
import type { EngramindConnectionDto } from "../types"

const when = (iso: string | null) => (iso ? format(new Date(iso), "dd/MM/yyyy 'às' HH:mm", { locale: ptBR }) : "nunca")

/** Estado do contexto das memórias (último OK, indisponível desde), do token do agente e do webhook. */
export function HealthCard({ state }: { state: EngramindConnectionDto }) {
    const health = state.memoryContext
    return (
        <motion.div {...cardMotion}>
            <Card icon={<Activity />} title="Estado" description="Como o atendimento está lendo as memórias do Engramind.">
                <dl className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                    <div>
                        <dt className="text-body-small text-subtle">Contexto das memórias</dt>
                        <dd className="mt-1 flex flex-wrap items-center gap-2">
                            {health.unavailable ? <Lozenge appearance="danger">{`Indisponível desde ${when(health.since)}`}</Lozenge> : <Lozenge appearance="success">Disponível</Lozenge>}
                        </dd>
                        {health.unavailable && <p className="mt-1 text-body-small text-subtle">O atendimento usa o último contexto em cache.{health.reason ? ` Motivo: ${health.reason}` : ""}</p>}
                    </div>
                    <div>
                        <dt className="text-body-small text-subtle">Última leitura com sucesso</dt>
                        <dd className="mt-1 text-body text-default">{when(health.lastOkAt)}</dd>
                    </div>
                    <div>
                        <dt className="text-body-small text-subtle">Token do Agente Atendente</dt>
                        <dd className="mt-1">{state.agentTokenConfigured ? <Lozenge appearance="success">Configurado</Lozenge> : <Lozenge appearance="warning">Ausente: execute a configuração automática</Lozenge>}</dd>
                    </div>
                    <div>
                        <dt className="text-body-small text-subtle">Webhook</dt>
                        <dd className="mt-1 break-all text-body text-default">
                            {state.webhookUrl ?? "Sem URL pública"} {state.webhookSecretConfigured ? <Lozenge appearance="success">Registrado</Lozenge> : <Lozenge appearance="neutral">Não registrado</Lozenge>}
                        </dd>
                    </div>
                </dl>
            </Card>
        </motion.div>
    )
}
