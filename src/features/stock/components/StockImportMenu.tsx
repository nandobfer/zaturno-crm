"use client"

import { FileSpreadsheet } from "lucide-react"
import { ImportMenu } from "@/features/spreadsheet-import/components/ImportMenu"
import { SpreadsheetImportPreviewDialog } from "@/features/spreadsheet-import/components/SpreadsheetImportPreviewDialog"
import { ImportChangedValue } from "@/features/spreadsheet-import/components/ImportChangedValue"
import { usePermissions } from "@/features/users/hooks/usePermissions"
import type { StockImportRowData } from "../services/stock-import-service"
import { useStockImport } from "../hooks/useStockImport"
import { formatStockQuantity } from "../utils/stock-status"

const quantity = (value: unknown) => (typeof value === "number" ? formatStockQuantity(value) : null)
const day = (value: unknown) => (typeof value === "string" ? value.split("-").reverse().join("/") : null)

/**
 * "Importar" da tela Estoque: planilha de saldos por produto e filial (`stock.import`) e o modelo.
 * Só aparece com a fonte do estoque = Planilha.
 */
export function StockImportMenu({ fonte }: { fonte: string | null }) {
    const { can } = usePermissions()
    const workflow = useStockImport()
    if (!can("stock.import") || fonte !== "planilha") return null
    return (
        <>
            <ImportMenu
                options={[{ key: "estoque", icon: FileSpreadsheet, title: "Estoque por filial", description: "Disponível, reservado, em trânsito e estoque mínimo", onSelect: () => workflow.open() }]}
                templates={[{ key: "estoque", label: "Baixar modelo de estoque", onSelect: () => void workflow.handleDownloadTemplate() }]}
                isImporting={workflow.isImporting}
            />
            <input {...workflow.getInputProps()} aria-label="Planilha de estoque" />
            <SpreadsheetImportPreviewDialog<StockImportRowData>
                open={workflow.previewOpen}
                onOpenChange={workflow.setPreviewOpen}
                data={workflow.importData}
                onConfirm={() => void workflow.handleConfirmImport()}
                isImporting={workflow.isImporting}
                title="Prévia da importação de estoque"
                description="Nos saldos que já existem, o valor atual aparece riscado embaixo do que muda; célula opcional em branco limpa o valor. Só as linhas válidas são gravadas."
                columns={[
                    { key: "produto", header: "Produto", cellClassName: "font-mono text-xs", render: (item) => item.produto },
                    { key: "filial", header: "Filial", cellClassName: "font-mono text-xs", render: (item) => item.filial },
                    { key: "disponivel", header: "Disponível", cellClassName: "text-right text-xs", className: "text-right", render: (item) => <ImportChangedValue item={item} field="disponivel" format={quantity} mono /> },
                    { key: "reservado", header: "Reservado", cellClassName: "text-right text-xs", className: "text-right", render: (item) => <ImportChangedValue item={item} field="reservado" format={quantity} mono /> },
                    { key: "emTransito", header: "Em trânsito", cellClassName: "text-right text-xs", className: "text-right", render: (item) => <ImportChangedValue item={item} field="emTransito" format={quantity} mono /> },
                    { key: "previsaoChegada", header: "Chegada", cellClassName: "text-xs", render: (item) => <ImportChangedValue item={item} field="previsaoChegada" format={day} /> },
                    { key: "estoqueMinimo", header: "Mínimo", cellClassName: "text-right text-xs", className: "text-right", render: (item) => <ImportChangedValue item={item} field="estoqueMinimo" format={quantity} mono /> },
                ]}
            />
        </>
    )
}
