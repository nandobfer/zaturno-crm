"use client"

import { motion } from "framer-motion"
import { DatabaseZap, Lock, Pencil, Sparkles } from "lucide-react"
import { toast } from "sonner"
import { IconAction } from "@/components/crm/icon-action"
import { Lozenge } from "@/components/zaturno/lozenge"
import { Switch } from "@/components/zaturno/switch"
import { listContainer, listItem } from "@/components/motion/presets"
import { apiErrorMessage } from "@/lib/api"
import type { SourceFieldColumn } from "@/features/data-sources/constants"
import { DEFAULT_PRESENTATION, DEFAULT_USES } from "../../constants"
import type { CustomFieldDto, PausedReason } from "../../types"
import { useArchiveCustomField, useCreateCustomField } from "../../hooks/useCustomFields"

const PERMISSION_NOTE: Record<string, string> = {
    "clients.credit.view": "Só para quem vê o crédito do cliente",
    "clients.purchases.view": "Só para quem vê o histórico de compras",
}

interface SourceFieldTogglesProps {
    fonte: string
    colunas: SourceFieldColumn[]
    /** Campos ligados a colunas desta fonte (ativos e arquivados). */
    linked: CustomFieldDto[]
    canManage: boolean
    /** Limite de campos ativos atingido: ligar fica bloqueado. */
    full: boolean
    onEdit: (field: CustomFieldDto) => void
    /** Integração que não é a fonte dos clientes (desligada ou trocada): só os campos ligados, que dá para desligar (arquivar); ligar e editar esperam ela voltar. */
    paused?: PausedReason | null
}

/**
 * "Dados do {fonte}": cada coluna que o conector lê vira um interruptor. Ligar cria o campo (ou
 * restaura o que estava desligado) com os padrões do conector; desligar arquiva — o valor fica.
 */
export function SourceFieldToggles({ fonte, colunas, linked, canManage, full, onEdit, paused = null }: SourceFieldTogglesProps) {
    const create = useCreateCustomField()
    const archive = useArchiveCustomField()
    const busy = create.isPending || archive.isPending

    const toggle = (column: SourceFieldColumn, on: boolean) => {
        const field = linked.find((item) => item.colunaFonte === column.coluna)
        if (field) return archive.mutate({ field, arquivado: !on })
        create.mutate(
            { entidade: "clientes", rotulo: column.rotulo, tipo: column.tipo, preenchidoPor: "fonte", colunaFonte: column.coluna, descricao: `${column.descricao}.`, apresentacao: { ...DEFAULT_PRESENTATION, ...column.padrao }, usos: DEFAULT_USES },
            { onError: (error) => toast.error(apiErrorMessage(error, "Não foi possível ligar o campo.")) },
        )
    }

    return (
        <section className="rounded-md border bg-card p-4" aria-labelledby="dados-fonte-title">
            <h2 id="dados-fonte-title" className="flex items-center gap-1.5 text-sm font-semibold">
                <DatabaseZap className="h-4 w-4 text-primary" aria-hidden />
                Dados do {fonte}
                {paused && <Lozenge appearance="warning">Pausado</Lozenge>}
            </h2>
            <p className="mt-0.5 text-xs text-muted-foreground">
                {paused === "outra_fonte"
                    ? `O ${fonte} não é a fonte dos clientes desta empresa: os campos ligados ficam com o último valor sincronizado e podem ser editados na ficha. Para ligar novos campos ou voltar a sincronizar, volte a usá-lo em Fontes de dados.`
                    : paused === "desligada"
                      ? `A integração ${fonte} está desligada para esta empresa: os campos ligados ficam com o último valor sincronizado e podem ser editados na ficha. Para ligar novos campos ou voltar a sincronizar, religue em Integrações da empresa.`
                      : "Ligue o que deve aparecer na ficha. Os valores vêm da sincronização e ficam travados; desligar tira da ficha sem apagar."}
            </p>
            <motion.ul variants={listContainer} initial="hidden" animate="visible" className="mt-2 divide-y">
                {colunas.map((column) => {
                    const field = linked.find((item) => item.colunaFonte === column.coluna)
                    const on = Boolean(field && !field.arquivado)
                    if (paused && !on) return null
                    const id = `fonte-${column.coluna}`
                    return (
                        <motion.li key={column.coluna} variants={listItem} className="flex items-center gap-3 py-2.5">
                            <label htmlFor={id} className="min-w-0 flex-1 cursor-pointer">
                                <span className="flex flex-wrap items-center gap-x-2 text-sm">
                                    {field?.rotulo ?? column.rotulo}
                                    {on && field?.apresentacao.destaque && (
                                        <span className="inline-flex items-center gap-1 rounded-full bg-primary/10 px-2 py-0.5 text-[11px] text-primary">
                                            <Sparkles className="h-3 w-3" aria-hidden /> Destaque
                                        </span>
                                    )}
                                </span>
                                <span className="block text-xs text-muted-foreground">
                                    {column.descricao}
                                    {column.permissao && (
                                        <span className="ml-1 inline-flex items-center gap-0.5">
                                            · <Lock className="h-3 w-3" aria-hidden /> {PERMISSION_NOTE[column.permissao] ?? "Com permissão própria"}
                                        </span>
                                    )}
                                </span>
                            </label>
                            {canManage && on && field && !paused && <IconAction icon={Pencil} label={`Editar ${field.rotulo}`} onClick={() => onEdit(field)} />}
                            {/* O texto ao lado também liga (label externo); o aria-label mantém o nome curto. */}
                            <Switch id={id} label={`Mostrar ${column.rotulo}`} isLabelHidden checked={on} onCheckedChange={(value) => toggle(column, value)} disabled={!canManage || busy || (!on && (full || paused !== null))} />
                        </motion.li>
                    )
                })}
            </motion.ul>
        </section>
    )
}
