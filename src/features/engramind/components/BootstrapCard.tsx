"use client"

import { format } from "date-fns"
import { ptBR } from "date-fns/locale"
import { AnimatePresence, motion, useReducedMotion } from "framer-motion"
import { Network } from "lucide-react"
import { Button } from "@/components/zaturno/button"
import { Card } from "@/components/zaturno/card"
import { Lozenge, type StatusAppearance } from "@/components/zaturno/lozenge"
import { cardMotion } from "@/features/integrations/components/detail/draft"
import { useRunBootstrap } from "../hooks/useEngramind"
import type { BootstrapStepStatus, EngramindConnectionDto } from "../types"

const STATUS: Record<BootstrapStepStatus, { label: string; appearance: StatusAppearance }> = {
    ok: { label: "OK", appearance: "success" },
    skipped: { label: "Já estava pronto", appearance: "neutral" },
    warn: { label: "Atenção", appearance: "warning" },
    error: { label: "Erro", appearance: "danger" },
    pending: { label: "Não executado", appearance: "neutral" },
}

/** Configuração automática: app, agente, canais, assinaturas, token do agente e webhook (idempotente). */
export function BootstrapCard({ state, readOnly }: { state: EngramindConnectionDto; readOnly: boolean }) {
    const reducedMotion = useReducedMotion()
    const run = useRunBootstrap()
    const bootstrap = state.bootstrap
    return (
        <motion.div {...cardMotion}>
            <Card
                icon={<Network />}
                title="Configuração automática"
                description="Cria o agente zaturno/agente-vendedor, o canal global, os canais das empresas, as assinaturas, o token do agente e o webhook. Pode ser repetida sem duplicar nada."
                actions={
                    !readOnly && (
                        <Button size="sm" appearance="primary" isLoading={run.isPending} loadingLabel="Configurando" disabled={!state.configured} onClick={() => run.mutate()}>
                            {bootstrap ? "Repetir configuração automática" : "Executar configuração automática"}
                        </Button>
                    )
                }
            >
                {!state.configured && <p className="text-body-small text-subtle">Preencha a URL base e o token do app na aba Geral e salve antes de executar.</p>}
                {state.configured && !bootstrap && <p className="text-body-small text-subtle">Ainda não executada.</p>}
                {bootstrap && (
                    <div className="space-y-3">
                        <p className="text-body-small text-subtlest">Última execução em {format(new Date(bootstrap.ranAt), "dd/MM/yyyy 'às' HH:mm", { locale: ptBR })}</p>
                        <ul className="flex flex-col divide-y rounded-lg border" aria-label="Passos da configuração automática">
                            <AnimatePresence initial={false}>
                                {bootstrap.steps.map((step, index) => (
                                    <motion.li
                                        key={step.id}
                                        initial={{ opacity: 0, y: 6 }}
                                        animate={{ opacity: 1, y: 0 }}
                                        transition={{ duration: reducedMotion ? 0 : 0.2, delay: reducedMotion ? 0 : index * 0.03 }}
                                        className="flex flex-col gap-1 px-3 py-2 sm:flex-row sm:items-start sm:justify-between"
                                        data-step={step.id}
                                    >
                                        <div className="min-w-0">
                                            <p className="text-body text-default">{step.label}</p>
                                            {step.message && <p className="text-body-small break-words text-subtle">{step.message}</p>}
                                        </div>
                                        <Lozenge appearance={STATUS[step.status].appearance}>{STATUS[step.status].label}</Lozenge>
                                    </motion.li>
                                ))}
                            </AnimatePresence>
                        </ul>
                    </div>
                )}
            </Card>
        </motion.div>
    )
}
