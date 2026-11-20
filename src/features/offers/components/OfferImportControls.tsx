"use client"

import { format, parse } from "date-fns"
import { Tags } from "lucide-react"
import { SpreadsheetImportPreviewDialog } from "@/features/spreadsheet-import/components/SpreadsheetImportPreviewDialog"
import { ImportMenu } from "@/features/spreadsheet-import/components/ImportMenu"
import type { OfferImportRowData } from "../services/offer-import-service"
import { useOfferImport } from "../hooks/useOfferImport"

const day = (value: string | null) => (value ? format(parse(value, "yyyy-MM-dd", new Date()), "dd/MM/yyyy") : "—")
const discount = (item: OfferImportRowData) => {
    if (item.descontoValor === null || !item.descontoTipo) return "—"
    if (item.descontoTipo === "percentual") return `${item.descontoValor.toLocaleString("pt-BR")}%`
    const value = item.descontoValor.toLocaleString("pt-BR", {
        style: "currency",
        currency: "BRL",
    })
    return item.descontoTipo === "valor" ? `- ${value}` : `por ${value}`
}

/** Carga de ofertas por planilha (permissão `offers.import`): uma linha por produto da oferta. */
export function OfferImportControls() {
    const workflow = useOfferImport()
    return (
        <>
            <ImportMenu
                options={[{ key: "ofertas", icon: Tags, title: "Ofertas", description: "Uma linha por produto da oferta, com vigência e desconto", onSelect: () => workflow.open() }]}
                templates={[{ key: "ofertas", label: "Baixar modelo de ofertas", onSelect: () => void workflow.handleDownloadTemplate() }]}
                isImporting={workflow.isImporting}
            />
            <input {...workflow.getInputProps()} aria-label="Planilha de ofertas" />
            <SpreadsheetImportPreviewDialog<OfferImportRowData>
                open={workflow.previewOpen}
                onOpenChange={workflow.setPreviewOpen}
                data={workflow.importData}
                onConfirm={() => void workflow.handleConfirmImport()}
                isImporting={workflow.isImporting}
                title="Prévia da carga de ofertas"
                labels={{
                    unchanged: "Igual à oferta gravada",
                    errorNotice: "Linhas com erro ficam fora da oferta; as demais são gravadas. Corrija a planilha e importe de novo para incluí-las.",
                }}
                columns={[
                    {
                        key: "codigo",
                        header: "Oferta",
                        cellClassName: "whitespace-nowrap font-mono text-xs",
                        render: (item) => item.codigo,
                    },
                    {
                        key: "nome",
                        header: "Nome",
                        cellClassName: "min-w-[160px] max-w-[240px] truncate text-sm",
                        render: (item) => <span title={item.nome}>{item.nome}</span>,
                    },
                    {
                        key: "vigencia",
                        header: "Vigência",
                        cellClassName: "whitespace-nowrap text-xs",
                        render: (item) => `${day(item.inicio)} a ${day(item.fim)}`,
                    },
                    {
                        key: "sku",
                        header: "SKU",
                        cellClassName: "whitespace-nowrap font-mono text-xs",
                        render: (item) => item.sku,
                    },
                    {
                        key: "desconto",
                        header: "Desconto",
                        cellClassName: "whitespace-nowrap text-right font-mono text-xs",
                        className: "whitespace-nowrap text-right",
                        render: discount,
                    },
                ]}
            />
        </>
    )
}
