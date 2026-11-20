"use client"

import { AlertTriangle } from "lucide-react"
import { cn } from "@/lib/utils"
import { brl } from "@/features/offers/components/shared/PriceTag"
import type { PaymentConditionDto, PriceImportRowStatus, PriceImportSheetDto } from "../../types"

const MAX_ROWS = 200

const STATUS: Record<PriceImportRowStatus, { label: string; className: string }> = {
    nova: { label: "Preço novo", className: "text-success" },
    atualizacao: { label: "Atualiza", className: "text-information" },
    sem_alteracao: { label: "Sem alteração", className: "text-muted-foreground" },
    erro: { label: "Erro", className: "text-destructive" },
}

/** Linhas de uma aba na prévia: valor novo por condição (e o anterior, quando muda) e o motivo/alerta. */
export function PriceImportSheetTable({ sheet, conditions }: { sheet: PriceImportSheetDto; conditions: PaymentConditionDto[] }) {
    const columns = sheet.condicoes.map((chave) => conditions.find((item) => item.chave === chave) ?? { chave, rotulo: chave })
    const rows = sheet.linhas.slice(0, MAX_ROWS)

    if (sheet.linhas.length === 0) return <p className="rounded-xl border bg-muted/30 p-6 text-center text-sm text-muted-foreground">Nenhuma linha com SKU ou preço nesta aba.</p>

    return (
        <div className="max-h-[45vh] overflow-auto rounded-xl border">
            <table className="w-full min-w-[720px] text-xs">
                <thead className="sticky top-0 z-10 bg-muted text-muted-foreground">
                    <tr>
                        <th scope="col" className="px-2 py-2 text-left font-medium">Linha</th>
                        <th scope="col" className="px-2 py-2 text-left font-medium">Situação</th>
                        <th scope="col" className="px-2 py-2 text-left font-medium">SKU</th>
                        <th scope="col" className="px-2 py-2 text-left font-medium">Descrição</th>
                        {columns.map((column) => (
                            <th key={column.chave} scope="col" className="px-2 py-2 text-right font-medium">
                                {column.rotulo}
                            </th>
                        ))}
                        <th scope="col" className="px-2 py-2 text-left font-medium">Observação</th>
                    </tr>
                </thead>
                <tbody>
                    {rows.map((row) => (
                        <tr key={row.linha} data-status={row.status} className={cn("border-t", row.status === "erro" && "bg-destructive/5", row.avisos.length > 0 && "bg-warning")}>
                            <td className="px-2 py-1.5 font-mono text-muted-foreground">{row.linha}</td>
                            <td className={cn("whitespace-nowrap px-2 py-1.5 font-semibold", STATUS[row.status].className)}>{STATUS[row.status].label}</td>
                            <td className="px-2 py-1.5 font-mono">{row.sku || "—"}</td>
                            <td className="max-w-[220px] truncate px-2 py-1.5" title={row.descricao}>
                                {row.descricao || "—"}
                            </td>
                            {columns.map((column) => {
                                const valor = row.valores[column.chave]
                                const antes = row.anteriores?.[column.chave]
                                return (
                                    <td key={column.chave} className="px-2 py-1.5 text-right font-mono tabular-nums">
                                        {typeof valor === "number" ? brl(valor) : "—"}
                                        {row.status === "atualizacao" && antes !== valor && <span className="block text-[10px] text-muted-foreground line-through">{typeof antes === "number" ? brl(antes) : "sem preço"}</span>}
                                    </td>
                                )
                            })}
                            <td className="min-w-[200px] px-2 py-1.5">
                                {row.motivo && <span className="text-destructive">{row.motivo}</span>}
                                {row.avisos.map((aviso) => (
                                    <span key={aviso} className="flex items-start gap-1 text-warning">
                                        <AlertTriangle className="mt-0.5 h-3 w-3 shrink-0" aria-hidden />
                                        {aviso}
                                    </span>
                                ))}
                            </td>
                        </tr>
                    ))}
                </tbody>
            </table>
            {sheet.linhas.length > MAX_ROWS && (
                <p className="border-t py-2 text-center text-xs text-muted-foreground">
                    Exibindo {MAX_ROWS} de {sheet.linhas.length} linhas. Ao confirmar, todas as linhas válidas desta aba são gravadas.
                </p>
            )}
        </div>
    )
}
