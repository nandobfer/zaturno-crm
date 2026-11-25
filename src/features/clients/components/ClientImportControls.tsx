"use client"

import { useQueryClient } from "@tanstack/react-query"
import { Users } from "lucide-react"
import { useCompanySlug } from "@/features/companies/hooks/useCompanySlug"
import { useSpreadsheetImportWorkflow } from "@/features/spreadsheet-import/hooks/useSpreadsheetImportWorkflow"
import { SpreadsheetImportPreviewDialog } from "@/features/spreadsheet-import/components/SpreadsheetImportPreviewDialog"
import { ImportMenu } from "@/features/spreadsheet-import/components/ImportMenu"
import type { ClientImportRowData } from "../services/client-import-service"
import { formatDocument } from "../utils/document"
import { formatPhone } from "../utils/phone"
import { clientKeys } from "../hooks/useClients"

/** Importar planilha de clientes e contatos (permissão própria `clients.import`). */
export function ClientImportControls() {
    const slug = useCompanySlug()
    const queryClient = useQueryClient()
    const workflow = useSpreadsheetImportWorkflow<ClientImportRowData>({
        baseUrl: `/${slug}/clients/import`,
        templateFilename: "modelo-clientes.xlsx",
        entityLabel: "clientes",
        onImportSuccess: () => void queryClient.invalidateQueries({ queryKey: clientKeys.all(slug) }),
    })

    return (
        <>
            <ImportMenu
                options={[{ key: "clientes", icon: Users, title: "Clientes e contatos", description: "Planilha com documento, razão social, filial e contato", onSelect: () => workflow.open() }]}
                templates={[{ key: "clientes", label: "Baixar modelo de clientes", onSelect: () => void workflow.handleDownloadTemplate() }]}
                isImporting={workflow.isImporting}
            />
            <input {...workflow.getInputProps()} aria-label="Planilha de clientes" />
            <SpreadsheetImportPreviewDialog<ClientImportRowData>
                open={workflow.previewOpen}
                onOpenChange={workflow.setPreviewOpen}
                data={workflow.importData}
                onConfirm={() => void workflow.handleConfirmImport()}
                isImporting={workflow.isImporting}
                title="Prévia da importação de clientes"
                columns={[
                    { key: "documento", header: "Documento", cellClassName: "font-mono text-xs", render: (item) => formatDocument(item.documento) || "—" },
                    { key: "razao", header: "Razão social", cellClassName: "max-w-[220px] truncate text-sm", render: (item) => item.razaoSocial },
                    { key: "filial", header: "Filial", className: "w-[80px]", render: (item) => item.filialCodigo },
                    {
                        key: "contato",
                        header: "Contato",
                        cellClassName: "text-xs",
                        render: (item) => {
                            const phones = [item.celular && formatPhone(item.celular), item.telefone && `${formatPhone(item.telefone)} (fixo)`].filter(Boolean)
                            return phones.length ? `${item.contatoNome ?? "—"} · ${phones.join(" · ")}` : "—"
                        },
                    },
                ]}
            />
        </>
    )
}
