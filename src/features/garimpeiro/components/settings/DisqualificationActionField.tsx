"use client"

import { useState } from "react"
import { AnimatePresence, motion } from "framer-motion"
import { Ban } from "lucide-react"
import { Button } from "@/components/zaturno/button"
import { Card } from "@/components/zaturno/card"
import { Select } from "@/components/zaturno/select"
import { OptionTabs } from "@/components/crm/option-tabs"
import { DEFAULT_FUNNEL_BOARD, kanbanColumns } from "@/features/funnel/board"
import { useFunnelBoard } from "@/features/funnel/hooks/useFunnelBoard"
import { guideTarget } from "@/features/guides/catalog/targets"
import { DISQUALIFY_ACTION_LABELS, DISQUALIFY_ACTIONS, type DisqualifyAction } from "../../constants"
import { useSaveGarimpeiroSettings } from "../../hooks/useGarimpeiro"
import type { GarimpeiroSettingsDto } from "../../types"

const reveal = { initial: { opacity: 0, height: 0 }, animate: { opacity: 1, height: "auto" }, exit: { opacity: 0, height: 0 }, transition: { duration: 0.2 } }

/**
 * O que acontece com o lead desqualificado (ZC-50): Perdido (com o motivo), Mover para uma coluna de andamento (com o
 * motivo como justificativa) ou Manter. Coluna de "Mover" que sumiu: aviso, e vale como Manter até trocar.
 */
export function DisqualificationActionField({ data, canEdit }: { data: GarimpeiroSettingsDto; canEdit: boolean }) {
    const save = useSaveGarimpeiroSettings()
    const { board } = useFunnelBoard()
    const [draft, setDraft] = useState<{ acao: DisqualifyAction; coluna: string | null } | null>(null)
    const value = draft ?? data.desqualificacao
    const columns = kanbanColumns(board ?? DEFAULT_FUNNEL_BOARD).filter((column) => column.tipo === "andamento")
    const dirty = draft !== null && JSON.stringify(draft) !== JSON.stringify(data.desqualificacao)
    const missingColumn = value.acao === "mover" && !value.coluna

    return (
        <Card icon={<Ban />} title="Lead desqualificado" description="Quando alguém clica em Desqualificar num lead trazido pelo agente, o motivo é obrigatório e o lead segue a ação abaixo." {...guideTarget("garimpeiro.desqualificacao.acao")}>
            <div className="space-y-3">
                <OptionTabs<DisqualifyAction>
                    aria-label="Ação da desqualificação"
                    value={value.acao}
                    disabled={!canEdit}
                    onChange={(acao) => setDraft({ acao, coluna: acao === "mover" ? value.coluna : null })}
                    options={DISQUALIFY_ACTIONS.map((acao) => ({ value: acao, label: DISQUALIFY_ACTION_LABELS[acao] }))}
                    className="w-full"
                />
                <AnimatePresence initial={false}>
                    {value.acao === "mover" && (
                        <motion.div key="coluna" {...reveal} className="overflow-hidden">
                            <Select
                                label="Coluna"
                                value={value.coluna ?? undefined}
                                placeholder="Escolha a coluna"
                                disabled={!canEdit}
                                options={columns.map((column) => ({ value: column.key, label: column.nome }))}
                                onValueChange={(coluna) => setDraft({ acao: "mover", coluna })}
                            />
                        </motion.div>
                    )}
                </AnimatePresence>
                {data.desqualificacaoAviso && !dirty && <p className="text-xs text-warning">{data.desqualificacaoAviso}</p>}
                {canEdit && (
                    <div className="flex justify-end">
                        <Button type="button" size="sm" appearance="primary" iconBefore="save" disabled={!dirty || missingColumn} isLoading={save.isPending} onClick={() => save.mutate({ desqualificacao: value }, { onSuccess: () => setDraft(null) })}>
                            Salvar
                        </Button>
                    </div>
                )}
            </div>
        </Card>
    )
}
