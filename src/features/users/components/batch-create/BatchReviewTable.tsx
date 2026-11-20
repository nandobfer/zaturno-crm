"use client"

import { X } from "lucide-react"
import { Button, IconButton } from "@/components/zaturno/button"
import { Card } from "@/components/zaturno/card"
import { Lozenge, type StatusAppearance } from "@/components/zaturno/lozenge"
import { InfiniteRowList } from "@/components/crm/infinite-row-list"
import { formatPhone } from "@/features/clients/utils/phone"
import type { BatchReviewDto } from "../../services/batch-create-service"
import type { BatchCreateRow, BatchCreateStatus } from "../../utils/batch-create-parser"

export const BATCH_STATUS: Record<BatchCreateStatus, { label: string; appearance: StatusAppearance }> = {
    cadastrar: { label: "Vai ser cadastrado", appearance: "success" },
    cadastrado: { label: "Já cadastrado", appearance: "neutral" },
    invalido: { label: "Inválido", appearance: "danger" },
    repetido: { label: "Repetido", appearance: "neutral" },
}

/**
 * Chave pelo conteúdo (e-mail, ou o texto da linha, + ocorrência), e não pelo número da linha: tirar
 * uma linha renumera as de baixo, e com a chave estável elas não piscam — só a removida sai animada.
 */
export function withStableKeys(rows: readonly BatchCreateRow[]): { key: string; row: BatchCreateRow }[] {
    const seen = new Map<string, number>()
    return rows.map((row) => {
        const base = row.email || row.original
        const n = seen.get(base) ?? 0
        seen.set(base, n + 1)
        return { key: `${base}#${n}`, row }
    })
}

const ORDER: BatchCreateStatus[] = ["cadastrar", "cadastrado", "invalido", "repetido"]

interface BatchReviewTableProps {
    review: BatchReviewDto
    /** Quantas pessoas serão gravadas (as de `cadastrar`). */
    toSave: number
    busy: boolean
    onRemove: (linha: number) => void
    onCreate: () => void
}

function ReviewRow({ row, busy, onRemove }: { row: BatchCreateRow; busy: boolean; onRemove: (linha: number) => void }) {
    const status = BATCH_STATUS[row.situacao]
    return (
        <div className="grid h-14 grid-cols-[minmax(0,2fr)_auto_minmax(0,2fr)_auto] items-center gap-3 border-b px-3" data-testid="lote-linha">
            <div className="min-w-0">
                <p className="truncate text-sm font-medium">{row.nome || "—"}</p>
                <p className="truncate text-xs text-muted-foreground">
                    {row.email || row.original}
                    {row.situacao !== "invalido" && row.telefone ? ` · ${formatPhone(row.telefone)}` : ""}
                </p>
            </div>
            <Lozenge appearance={status.appearance}>{status.label}</Lozenge>
            <p className="truncate text-xs text-muted-foreground" title={row.motivo ?? undefined}>
                {row.motivo ?? ""}
            </p>
            <IconButton icon={X} label={`Tirar a linha ${row.linha} da lista`} appearance="subtle" onClick={() => onRemove(row.linha)} disabled={busy} />
        </div>
    )
}

/** Passo 3 do cadastro em lote: o que acontece com cada linha. Nada foi gravado ainda. */
export function BatchReviewTable({ review, toSave, busy, onRemove, onCreate }: BatchReviewTableProps) {
    return (
        <Card title="3. Revisão" headingLevel={2} description="Nada foi gravado ainda. Tire da lista quem não deve ser cadastrado.">
            <div className="flex flex-col gap-4">
                <ul className="flex flex-wrap gap-2" aria-label="Resumo da revisão">
                    {ORDER.filter((status) => review.contagem[status] > 0).map((status) => (
                        <li key={status}>
                            <Lozenge appearance={BATCH_STATUS[status].appearance}>
                                {`${review.contagem[status]} · ${BATCH_STATUS[status].label}`}
                            </Lozenge>
                        </li>
                    ))}
                </ul>
                <InfiniteRowList
                    items={withStableKeys(review.linhas)}
                    getKey={(item) => item.key}
                    renderRow={(item) => <ReviewRow row={item.row} busy={busy} onRemove={onRemove} />}
                    rowHeight={56}
                    hasMore={false}
                    isFetchingMore={false}
                    onLoadMore={() => undefined}
                    className="rounded-md border"
                />
                <div className="flex justify-end">
                    <Button appearance="primary" onClick={onCreate} disabled={busy || toSave === 0}>
                        {toSave === 0 ? "Ninguém para cadastrar" : `Cadastrar ${toSave}`}
                    </Button>
                </div>
            </div>
        </Card>
    )
}
