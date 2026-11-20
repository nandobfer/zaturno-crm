"use client"

import { useQueryClient } from "@tanstack/react-query"
import { UserPlus } from "lucide-react"
import { useCompanySlug } from "@/features/companies/hooks/useCompanySlug"
import { useSpreadsheetImportWorkflow } from "@/features/spreadsheet-import/hooks/useSpreadsheetImportWorkflow"
import { SpreadsheetImportPreviewDialog } from "@/features/spreadsheet-import/components/SpreadsheetImportPreviewDialog"
import { ImportMenu } from "@/features/spreadsheet-import/components/ImportMenu"
import { formatDocument } from "@/features/clients/utils/document"
import { formatPhone } from "@/features/clients/utils/phone"
import { STAGE_LABEL, type LeadStage } from "../constants"
import type { LeadImportRowData } from "../services/lead-import-service"
import { funnelKeys } from "../hooks/useFunnel"

const stageText = (item: LeadImportRowData) =>
    item.etapaAtual ? `Mantém ${STAGE_LABEL[item.etapaAtual as LeadStage] ?? item.etapaAtual}` : STAGE_LABEL[item.etapa ?? "prospeccao"]

/** Importar planilha de leads (permissão própria `funnel.import`): cliente por documento ou temporário. */
export function LeadImportControls() {
    const slug = useCompanySlug()
    const queryClient = useQueryClient()
    const workflow = useSpreadsheetImportWorkflow<LeadImportRowData>({
        baseUrl: `/${slug}/leads/import`,
        templateFilename: "modelo-leads.xlsx",
        entityLabel: "leads",
        onImportSuccess: () => void queryClient.invalidateQueries({ queryKey: funnelKeys.all(slug) }),
    })

    return (
        <>
            <ImportMenu
                options={[{ key: "leads", icon: UserPlus, title: "Leads", description: "Cliente pelo documento ou temporário pelo celular, com etapa e responsável", onSelect: () => workflow.open() }]}
                templates={[{ key: "leads", label: "Baixar modelo de leads", onSelect: () => void workflow.handleDownloadTemplate() }]}
                isImporting={workflow.isImporting}
            />
            <input {...workflow.getInputProps()} aria-label="Planilha de leads" />
            <SpreadsheetImportPreviewDialog<LeadImportRowData>
                open={workflow.previewOpen}
                onOpenChange={workflow.setPreviewOpen}
                data={workflow.importData}
                onConfirm={() => void workflow.handleConfirmImport()}
                isImporting={workflow.isImporting}
                title="Prévia da importação de leads"
                columns={[
                    { key: "tipo", header: "Tipo", className: "w-[100px]", render: (item) => (item.tipo === "cliente" ? "Cliente" : "Temporário") },
                    { key: "nome", header: "Cliente / nome", cellClassName: "max-w-[220px] truncate text-sm", render: (item) => item.nome || "—" },
                    {
                        key: "identificacao",
                        header: "Documento / celular",
                        cellClassName: "font-mono text-xs",
                        render: (item) => (item.documento ? formatDocument(item.documento) : item.celular ? formatPhone(item.celular) : "—"),
                    },
                    { key: "etapa", header: "Etapa", cellClassName: "text-xs", render: stageText },
                    { key: "responsavel", header: "Responsável", cellClassName: "max-w-[180px] truncate text-xs", render: (item) => item.responsavelEmail ?? "—" },
                ]}
            />
        </>
    )
}
