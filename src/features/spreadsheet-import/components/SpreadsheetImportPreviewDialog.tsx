"use client"

import type { ReactNode } from "react"
import { Alert } from "@/components/zaturno/alert"
import { Button } from "@/components/zaturno/button"
import type { IconName } from "@/components/zaturno/icons/registry"
import { Lozenge, type StatusAppearance } from "@/components/zaturno/lozenge"
import { Modal } from "@/components/zaturno/modal"
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/crm/table"
import { AnimatedNumber } from "@/components/motion/AnimatedNumber"
import { cn } from "@/lib/zaturno/utils"
import { countTotals, type ImportRowStatus, type ValidatedImportRow } from "../types"

/**
 * Prévia da importação (cópia de `pricing/components/shared/SpreadsheetImportPreviewDialog`
 * do Smart Desk), com a classificação do servidor: nova, atualização ou erro com motivo.
 */

export interface SpreadsheetPreviewColumn<TData> {
    key: string
    header: ReactNode
    className?: string
    cellClassName?: string
    render: (item: TData, index: number) => ReactNode
}

interface SpreadsheetImportPreviewDialogProps<TData> {
    open: boolean
    onOpenChange: (open: boolean) => void
    data: ValidatedImportRow<TData>[]
    onConfirm: () => void
    isImporting: boolean
    columns: SpreadsheetPreviewColumn<TData>[]
    title?: string
    description?: string
    maxPreviewRows?: number
    /** Textos da prévia quando a importação não cria nem atualiza registros (ex.: lista da campanha). */
    labels?: {
        status?: Partial<Record<ImportRowStatus, string>>
        /** Contadores exibidos (padrão: novas, atualizações e erros). */
        counters?: ImportRowStatus[]
        ready?: string
        /** Texto da linha sem alteração (padrão: "Igual ao cadastro, não é gravada"). */
        unchanged?: string
        confirm?: (count: number) => string
        errorNotice?: string
    }
}

const STATUS_META: Record<ImportRowStatus, { label: string; icon?: IconName; appearance: StatusAppearance }> = {
    nova: { label: "Nova", icon: "circle-check", appearance: "success" },
    atualizacao: { label: "Atualização", icon: "refresh-cw", appearance: "information" },
    sem_alteracao: { label: "Sem alteração", appearance: "neutral" },
    erro: { label: "Erro", icon: "circle-alert", appearance: "danger" },
}

function StatusCell({ status, label }: { status: ImportRowStatus; label?: string }) {
    const meta = STATUS_META[status]
    return (
        <Lozenge appearance={meta.appearance} icon={meta.icon}>
            {label ?? meta.label}
        </Lozenge>
    )
}

/** Colunas da faixa de contadores (total + um por situação); classes literais para o Tailwind. */
const GRID_COLS: Record<number, string> = { 2: "sm:grid-cols-2", 3: "sm:grid-cols-3", 4: "sm:grid-cols-4", 5: "sm:grid-cols-5" }

function Counter({ label, value, className }: { label: string; value: number; className?: string }) {
    return (
        <div className="flex items-center justify-between text-sm">
            <span className="text-subtle">{label}</span>
            <AnimatedNumber value={value} className={cn("font-bold", className)} />
        </div>
    )
}

export function SpreadsheetImportPreviewDialog<TData>({
    open,
    onOpenChange,
    data,
    onConfirm,
    isImporting,
    columns,
    title = "Prévia da importação",
    description = "Revise os dados e as validações automáticas antes de confirmar.",
    maxPreviewRows = 200,
    labels,
}: SpreadsheetImportPreviewDialogProps<TData>) {
    const totais = countTotals(data)
    const validItems = totais.nova + totais.atualizacao
    const displayData = maxPreviewRows ? data.slice(0, maxPreviewRows) : data
    const hiddenCount = data.length - displayData.length
    // "Sem alteração" só entra no padrão quando alguma linha vem assim (só a importação de filiais compara).
    const counters = labels?.counters ?? ((totais.sem_alteracao ? ["nova", "atualizacao", "sem_alteracao", "erro"] : ["nova", "atualizacao", "erro"]) as ImportRowStatus[])
    const counterLabel: Record<ImportRowStatus, string> = {
        nova: `${labels?.status?.nova ?? "Novas"}:`,
        atualizacao: `${labels?.status?.atualizacao ?? "Atualizações"}:`,
        sem_alteracao: `${labels?.status?.sem_alteracao ?? "Sem alteração"}:`,
        erro: `${labels?.status?.erro ?? "Com erro"}:`,
    }
    const counterClass: Record<ImportRowStatus, string | undefined> = { nova: "text-success", atualizacao: "text-information", sem_alteracao: undefined, erro: totais.erro ? "text-danger" : undefined }

    return (
        <Modal
            open={open}
            onOpenChange={onOpenChange}
            size="xl"
            // Prévia é tabela larga: até 1280px (o "xl" para em 1024px), sem passar da tela.
            className="max-w-[80rem]"
            icon="file-text"
            title={title}
            description={description}
            footer={
                <>
                    <Button onClick={() => onOpenChange(false)} disabled={isImporting}>
                        Cancelar
                    </Button>
                    <Button appearance="primary" onClick={onConfirm} disabled={validItems === 0} isLoading={isImporting} loadingLabel="Importando...">
                        {labels?.confirm ? labels.confirm(validItems) : `Confirmar (${validItems} linhas)`}
                    </Button>
                </>
            }
        >
            <div className="flex flex-col gap-4 pb-2">
                <div className="flex max-h-[50vh] flex-col overflow-hidden rounded-md border border-default">
                    <div className="flex-1 overflow-auto">
                        <Table>
                            <TableHeader className="sticky top-0 z-20 bg-surface-sunken">
                                <TableRow>
                                    {/* Linha e Status ocupam só o conteúdo; a sobra vai para os dados e as observações. */}
                                    <TableHead className="w-px whitespace-nowrap">Linha</TableHead>
                                    <TableHead className="w-px whitespace-nowrap">Status</TableHead>
                                    {columns.map((column) => (
                                        <TableHead key={column.key} className={column.className}>
                                            {column.header}
                                        </TableHead>
                                    ))}
                                    <TableHead className="min-w-[260px]">Observações</TableHead>
                                </TableRow>
                            </TableHeader>
                            <TableBody>
                                {displayData.map((row, index) => {
                                    const isError = row.status === "erro"
                                    const unchanged = row.status === "sem_alteracao"
                                    return (
                                        <TableRow
                                            key={row.linha}
                                            data-status={row.status}
                                            className={cn("transition-colors hover:bg-neutral-subtle-hovered", isError && "bg-danger hover:bg-danger", unchanged && "text-subtle")}
                                        >
                                            <TableCell className="whitespace-nowrap font-mono text-xs text-subtle">{row.linha}</TableCell>
                                            <TableCell className="whitespace-nowrap">
                                                <StatusCell status={row.status} label={labels?.status?.[row.status]} />
                                            </TableCell>
                                            {columns.map((column) => (
                                                <TableCell key={column.key} className={column.cellClassName}>
                                                    {column.render(row.dados, index)}
                                                </TableCell>
                                            ))}
                                            <TableCell>
                                                <span className={cn("text-[11px] font-medium leading-snug", isError ? "text-danger" : row.aviso ? "text-warning" : unchanged ? "text-subtle" : "text-success")}>
                                                    {isError ? row.motivo : (row.aviso ?? (unchanged ? (labels?.unchanged ?? "Igual ao cadastro, não é gravada") : (labels?.ready ?? "Pronto para importar")))}
                                                </span>
                                            </TableCell>
                                        </TableRow>
                                    )
                                })}
                            </TableBody>
                        </Table>
                    </div>
                    {hiddenCount > 0 && (
                        <p className="py-2 text-center text-xs text-subtle">
                            Exibindo {displayData.length} de {data.length} linhas — todas as válidas serão importadas ao confirmar.
                        </p>
                    )}
                </div>

                <div className={cn("grid gap-2", GRID_COLS[counters.length + 1])}>
                    <Counter label="Total de linhas:" value={data.length} />
                    {counters.map((status) => (
                        <Counter key={status} label={counterLabel[status]} value={totais[status] ?? 0} className={counterClass[status]} />
                    ))}
                </div>
                {totais.erro > 0 && (
                    <Alert appearance="danger">{labels?.errorNotice ?? "Linhas com erro não serão importadas. Corrija a planilha e importe novamente se precisar."}</Alert>
                )}
            </div>
        </Modal>
    )
}
