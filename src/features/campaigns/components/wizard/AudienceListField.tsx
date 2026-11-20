"use client"

import { AnimatePresence, motion, useReducedMotion } from "framer-motion"
import { FileSpreadsheet } from "lucide-react"
import { format } from "date-fns"
import { ptBR } from "date-fns/locale"
import { toast } from "sonner"
import { Button } from "@/components/zaturno/button"
import { useCompanySlug } from "@/features/companies/hooks/useCompanySlug"
import { ImportMenu } from "@/features/spreadsheet-import/components/ImportMenu"
import { SpreadsheetImportPreviewDialog, type SpreadsheetPreviewColumn } from "@/features/spreadsheet-import/components/SpreadsheetImportPreviewDialog"
import { useSpreadsheetImportWorkflow } from "@/features/spreadsheet-import/hooks/useSpreadsheetImportWorkflow"
import { formatDocument } from "@/features/clients/utils/document"
import type { AudienceListInput } from "../../schemas"
import type { AudienceListRowData } from "../../types"

interface AudienceListFieldProps {
    value: AudienceListInput | null | undefined
    onChange: (value: AudienceListInput | null) => void
    disabled?: boolean
}

const COLUMNS: SpreadsheetPreviewColumn<AudienceListRowData>[] = [
    { key: "documento", header: "CNPJ/CPF", cellClassName: "font-mono text-xs tabular-nums", render: (row) => formatDocument(row.documento) || row.documento || "—" },
    { key: "cliente", header: "Cliente", render: (row) => row.razaoSocial ?? <span className="text-muted-foreground">—</span> },
]

const plural = (count: number) => `${count.toLocaleString("pt-BR")} ${count === 1 ? "cliente" : "clientes"}`

/**
 * Lista de clientes específicos (planilha com CNPJ/CPF), no padrão da importação: modelo para baixar,
 * upload, prévia com cada linha classificada e confirmação levando só os encontrados para o segmento. A
 * lista é gravada com a campanha; com ela, o público fica restrito aos clientes da lista.
 */
export function AudienceListField({ value, onChange, disabled }: AudienceListFieldProps) {
    const slug = useCompanySlug()
    const reduceMotion = useReducedMotion()
    const workflow = useSpreadsheetImportWorkflow<AudienceListRowData>({ baseUrl: `/${slug}/campaigns/audience-list`, templateFilename: "modelo-lista-clientes-campanha.xlsx", entityLabel: "clientes" })

    const confirm = () => {
        const clientIds = [...new Set(workflow.importData.filter((row) => row.status !== "erro").map((row) => row.dados.clientId).filter((id): id is string => Boolean(id)))]
        if (!clientIds.length) return
        onChange({ clientIds, arquivo: workflow.fileName ?? "planilha.xlsx", importadaEm: new Date().toISOString() })
        workflow.setPreviewOpen(false)
        toast.success(`Lista importada: ${plural(clientIds.length)}. Salve a campanha para gravá-la.`)
    }

    return (
        <div className="space-y-3">
            <AnimatePresence mode="wait" initial={false}>
                {value?.clientIds.length ? (
                    <motion.div
                        key="list"
                        initial={reduceMotion ? false : { opacity: 0, y: 6 }}
                        animate={{ opacity: 1, y: 0 }}
                        exit={reduceMotion ? undefined : { opacity: 0, y: -6 }}
                        transition={{ duration: 0.2 }}
                        className="flex items-center gap-3 rounded-md border border-primary/30 bg-primary/5 p-3"
                        data-testid="audience-list-card"
                    >
                        <FileSpreadsheet className="h-5 w-5 shrink-0 text-primary" aria-hidden />
                        <div className="min-w-0 flex-1">
                            <p className="text-sm font-semibold">Lista importada: {plural(value.clientIds.length)}</p>
                            <p className="truncate text-xs text-muted-foreground">
                                {value.arquivo}
                                {value.importadaEm && ` · ${format(new Date(value.importadaEm), "dd/MM/yyyy HH:mm", { locale: ptBR })}`}
                            </p>
                        </div>
                        {!disabled && (
                            <Button appearance="subtle" size="sm" iconBefore="x" onClick={() => onChange(null)} aria-label="Remover lista importada">
                                Remover
                            </Button>
                        )}
                    </motion.div>
                ) : (
                    <motion.p key="empty" initial={reduceMotion ? false : { opacity: 0 }} animate={{ opacity: 1 }} exit={reduceMotion ? undefined : { opacity: 0 }} className="text-xs text-muted-foreground">
                        Sem lista, o público sai das filiais e dos filtros. Com lista, só os clientes dela entram (e ainda precisam passar nas filiais e nos filtros).
                    </motion.p>
                )}
            </AnimatePresence>
            {!disabled && (
                <>
                    <ImportMenu
                        options={[{ key: "lista", icon: FileSpreadsheet, title: "Lista de clientes", description: "Planilha com CNPJ/CPF dos clientes", onSelect: () => workflow.open() }]}
                        templates={[{ key: "lista", label: "Baixar modelo da lista", onSelect: () => void workflow.handleDownloadTemplate() }]}
                        isImporting={workflow.isImporting}
                    />
                    <input {...workflow.getInputProps()} aria-label="Planilha da lista de clientes" />
                </>
            )}
            <SpreadsheetImportPreviewDialog
                open={workflow.previewOpen}
                onOpenChange={workflow.setPreviewOpen}
                data={workflow.importData}
                onConfirm={confirm}
                isImporting={false}
                columns={COLUMNS}
                title="Prévia da lista de clientes"
                description="Só os clientes encontrados entram na campanha."
                labels={{
                    status: { nova: "Encontrado", erro: "Fora da lista" },
                    counters: ["nova", "erro"],
                    ready: "Cliente encontrado",
                    confirm: (count) => `Usar ${plural(count)}`,
                    errorNotice: "Linhas não encontradas, fora da sua carteira/filial, repetidas ou inválidas não entram na campanha.",
                }}
            />
        </div>
    )
}
