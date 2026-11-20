"use client"

import { useState } from "react"
import { FileSpreadsheet, Table2 } from "lucide-react"
import { ImportMenu, type ImportMenuOption } from "@/features/spreadsheet-import/components/ImportMenu"
import { SpreadsheetImportPreviewDialog } from "@/features/spreadsheet-import/components/SpreadsheetImportPreviewDialog"
import { ImportChangedValue } from "@/features/spreadsheet-import/components/ImportChangedValue"
import { usePermissions } from "@/features/users/hooks/usePermissions"
import type { ProductImportRowData } from "../../services/product-import-service"
import { useProductImport } from "../../hooks/useProductImport"
import { PriceImportDialog } from "../price-import/PriceImportDialog"

const brl = (value: unknown) => (typeof value === "number" ? value.toLocaleString("pt-BR", { style: "currency", currency: "BRL" }) : null)
const situacao = (value: unknown) => (value === undefined || value === null ? null : value ? "Ativo" : "Inativo")

/**
 * Um só botão "Importar" no cabeçalho de Produtos: cadastro por planilha (`products.import`),
 * tabela de preços por UF (`products.prices.import`) e o modelo do cadastro. Sem nenhuma das duas
 * permissões, o botão não aparece.
 */
export function ProductImportMenu() {
    const { can } = usePermissions()
    const canProducts = can("products.import")
    const canPrices = can("products.prices.import")
    const workflow = useProductImport()
    const [pricesOpen, setPricesOpen] = useState(false)
    if (!canProducts && !canPrices) return null
    const options: ImportMenuOption[] = [
        ...(canProducts ? [{ key: "cadastro", icon: FileSpreadsheet, title: "Cadastro de produtos", description: "Planilha com SKU, nome, categoria e preço à vista", onSelect: () => workflow.open() }] : []),
        ...(canPrices ? [{ key: "precos", icon: Table2, title: "Tabela de preços por UF", description: "Preço por UF e condição de pagamento, a partir de um dia", onSelect: () => setPricesOpen(true) }] : []),
    ]

    return (
        <>
            <ImportMenu
                options={options}
                templates={canProducts ? [{ key: "cadastro", label: "Baixar modelo de cadastro", onSelect: () => void workflow.handleDownloadTemplate() }] : []}
                isImporting={workflow.isImporting}
            />

            {canProducts && <input {...workflow.getInputProps()} aria-label="Planilha de cadastro de produtos" />}
            {canPrices && <PriceImportDialog open={pricesOpen} onOpenChange={setPricesOpen} />}
            <SpreadsheetImportPreviewDialog<ProductImportRowData>
                open={workflow.previewOpen}
                onOpenChange={workflow.setPreviewOpen}
                data={workflow.importData}
                onConfirm={() => void workflow.handleConfirmImport()}
                isImporting={workflow.isImporting}
                title="Prévia da carga de produtos"
                description="Nos produtos que já existem, o valor atual aparece riscado embaixo do que muda; célula em branco mantém o que está gravado (para apagar um campo, use a tela do produto). Linhas sem alteração não são gravadas."
                columns={[
                    { key: "sku", header: "SKU", cellClassName: "whitespace-nowrap font-mono text-xs", render: (item) => item.sku },
                    { key: "nome", header: "Nome", cellClassName: "min-w-[200px] max-w-[280px] text-sm", render: (item) => <ImportChangedValue item={item} field="nome" /> },
                    { key: "descricao", header: "Descrição", cellClassName: "min-w-[180px] max-w-[260px] text-xs", render: (item) => <ImportChangedValue item={item} field="descricao" /> },
                    { key: "categoria", header: "Categoria", cellClassName: "min-w-[100px] max-w-[160px] text-xs", render: (item) => <ImportChangedValue item={item} field="categoria" /> },
                    { key: "unidade", header: "Unid.", className: "w-px whitespace-nowrap", cellClassName: "whitespace-nowrap text-xs", render: (item) => <ImportChangedValue item={item} field="unidade" /> },
                    { key: "ativo", header: "Situação", className: "w-px whitespace-nowrap", cellClassName: "whitespace-nowrap text-xs", render: (item) => <ImportChangedValue item={item} field="ativo" format={situacao} /> },
                    { key: "preco", header: "Preço", cellClassName: "whitespace-nowrap text-right text-xs", className: "whitespace-nowrap text-right", render: (item) => <ImportChangedValue item={item} field="preco" format={brl} mono /> },
                ]}
            />
        </>
    )
}
