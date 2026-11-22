"use client"

import { useQueryClient } from "@tanstack/react-query"
import { MapPin } from "lucide-react"
import { useSpreadsheetImportWorkflow } from "@/features/spreadsheet-import/hooks/useSpreadsheetImportWorkflow"
import { SpreadsheetImportPreviewDialog } from "@/features/spreadsheet-import/components/SpreadsheetImportPreviewDialog"
import { ImportMenu } from "@/features/spreadsheet-import/components/ImportMenu"
import { ImportChangedValue } from "@/features/spreadsheet-import/components/ImportChangedValue"
import type { BranchImportRowData } from "../services/branch-import"
import { companyKeys, type CompanyApiTarget } from "../hooks/useCompanies"
import { companyPlanKeys } from "@/features/company-plan/hooks/company-plan-keys"
import { companyDirectoryKeys } from "../hooks/useCompanyDirectory"

/** Importar planilha de filiais e regionais (permissão própria: `branches.import` ou, na empresa, `company.branches.import`). */
export function BranchImportControls({ target }: { target: CompanyApiTarget }) {
    const queryClient = useQueryClient()
    const { cacheId: companyId, apiBase } = target
    const workflow = useSpreadsheetImportWorkflow<BranchImportRowData>({
        baseUrl: `${apiBase}/branches/import`,
        templateFilename: "modelo-filiais.xlsx",
        entityLabel: "filiais",
        onImportSuccess: () => {
            void queryClient.invalidateQueries({ queryKey: companyKeys.branches(companyId) })
            void queryClient.invalidateQueries({ queryKey: companyKeys.regions(companyId) })
            void queryClient.invalidateQueries({ queryKey: companyKeys.all })
            void queryClient.invalidateQueries({ queryKey: companyPlanKeys.all })
            void queryClient.invalidateQueries({ queryKey: companyDirectoryKeys.all })
        },
    })

    return (
        <>
            <ImportMenu
                options={[{ key: "filiais", icon: MapPin, title: "Filiais e regionais", description: "Planilha com código, nome, cidade, UF e regional", onSelect: () => workflow.open() }]}
                templates={[{ key: "filiais", label: "Baixar modelo de filiais", onSelect: () => void workflow.handleDownloadTemplate() }]}
                isImporting={workflow.isImporting}
                size="sm"
            />
            <input {...workflow.getInputProps()} aria-label="Planilha de filiais" />
            <SpreadsheetImportPreviewDialog<BranchImportRowData>
                open={workflow.previewOpen}
                onOpenChange={workflow.setPreviewOpen}
                data={workflow.importData}
                onConfirm={() => void workflow.handleConfirmImport()}
                isImporting={workflow.isImporting}
                title="Prévia da importação de filiais"
                description="Nas filiais que já existem, o valor atual aparece riscado embaixo do que muda. Linhas sem alteração não são gravadas."
                columns={[
                    { key: "codigo", header: "Código", className: "w-[100px]", cellClassName: "font-mono text-xs", render: (item) => item.codigo },
                    { key: "nome", header: "Nome", cellClassName: "max-w-[180px] text-sm", render: (item) => <ImportChangedValue item={item} field="nome" /> },
                    { key: "cidade", header: "Cidade/UF", cellClassName: "max-w-[140px] text-xs", render: (item) => <ImportChangedValue item={item} field="cidadeUf" /> },
                    { key: "regional", header: "Regional", cellClassName: "max-w-[140px] text-xs", render: (item) => <ImportChangedValue item={item} field="regional" /> },
                    {
                        key: "endereco",
                        header: "Endereço",
                        cellClassName: "max-w-[200px] text-xs",
                        render: (item) => (
                            <>
                                <ImportChangedValue item={item} field="endereco" />
                                {(item.coordenadas || item.antes?.coordenadas !== undefined) && <ImportChangedValue item={item} field="coordenadas" mono />}
                            </>
                        ),
                    },
                ]}
            />
        </>
    )
}
