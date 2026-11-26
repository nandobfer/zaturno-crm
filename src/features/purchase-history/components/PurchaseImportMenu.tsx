"use client"

import { FileSpreadsheet } from "lucide-react"
import { ImportMenu } from "@/features/spreadsheet-import/components/ImportMenu"
import { SpreadsheetImportPreviewDialog } from "@/features/spreadsheet-import/components/SpreadsheetImportPreviewDialog"
import { ImportChangedValue } from "@/features/spreadsheet-import/components/ImportChangedValue"
import { usePermissions } from "@/features/users/hooks/usePermissions"
import type { PurchaseImportRowData } from "../services/purchase-import-service"
import { usePurchaseImport } from "../hooks/usePurchaseImport"

const quantity = (value: unknown) => (typeof value === "number" ? value.toLocaleString("pt-BR", { maximumFractionDigits: 3 }) : null)

/**
 * "Importar planilha" da linha Histórico de compras em Fontes de dados (issue #125): total mensal por
 * cliente, produto e filial (`purchase_history.import`) e o modelo. Só com a fonte do histórico = Planilha.
 */
export function PurchaseImportMenu({ fonte }: { fonte: string | null }) {
    const { can } = usePermissions()
    const workflow = usePurchaseImport()
    if (!can("purchase_history.import") || fonte !== "planilha") return null
    return (
        <>
            <ImportMenu
                options={[{ key: "historico", icon: FileSpreadsheet, title: "Histórico de compras", description: "Total comprado por cliente, produto, filial e mês", onSelect: () => workflow.open() }]}
                templates={[{ key: "historico", label: "Baixar modelo do histórico", onSelect: () => void workflow.handleDownloadTemplate() }]}
                isImporting={workflow.isImporting}
            />
            <input {...workflow.getInputProps()} aria-label="Planilha de histórico de compras" />
            <SpreadsheetImportPreviewDialog<PurchaseImportRowData>
                open={workflow.previewOpen}
                onOpenChange={workflow.setPreviewOpen}
                data={workflow.importData}
                onConfirm={() => void workflow.handleConfirmImport()}
                isImporting={workflow.isImporting}
                title="Prévia da importação do histórico de compras"
                description="Cada mês de cada filial da planilha é SUBSTITUÍDO: o que estava gravado naquele mês e filial e não está na planilha é apagado. Só as linhas válidas são gravadas."
                columns={[
                    { key: "cliente", header: "Cliente", cellClassName: "font-mono text-xs", render: (item) => item.cliente },
                    { key: "produto", header: "Produto", cellClassName: "font-mono text-xs", render: (item) => item.produto },
                    { key: "filial", header: "Filial", cellClassName: "font-mono text-xs", render: (item) => item.filial },
                    { key: "mes", header: "Mês", cellClassName: "text-xs", render: (item) => item.mes },
                    { key: "ultimaCompra", header: "Última compra", cellClassName: "text-xs", render: (item) => <ImportChangedValue item={item} field="ultimaCompra" /> },
                    { key: "quantidade", header: "Quantidade", cellClassName: "text-right text-xs", className: "text-right", render: (item) => <ImportChangedValue item={item} field="quantidade" format={quantity} mono /> },
                ]}
            />
        </>
    )
}
