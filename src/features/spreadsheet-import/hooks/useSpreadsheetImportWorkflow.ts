"use client"

import { useCallback, useState } from "react"
import { useDropzone } from "react-dropzone"
import { toast } from "sonner"
import { api, apiErrorMessage } from "@/lib/api"
import type { ApiResponse } from "@/lib/types/api"
import {
    isValidImportRow,
    type ImportExecutionResult,
    type ImportRowStatus,
    type ImportValidationResult,
    type RawImportRow,
    type ValidatedImportRow,
} from "../types"
import { downloadSpreadsheet, parseSpreadsheetFile, SpreadsheetLimitError } from "../utils/spreadsheet"

/**
 * Workflow de importação por planilha (cópia generalizada de
 * `features/pricing/hooks/useSpreadsheetImportWorkflow.ts` do Smart Desk).
 *
 * A validação é SEMPRE do servidor (`POST {baseUrl}/validate`), que classifica cada linha
 * como nova, atualização ou erro. A confirmação (`POST {baseUrl}`) reenvia só as válidas; o
 * servidor revalida antes de gravar. `GET {baseUrl}/template` devolve o modelo.
 */

export interface UseSpreadsheetImportWorkflowOptions {
    /** Base das rotas de importação, sem `/api` (ex.: `/acme/clients/import`). */
    baseUrl: string
    templateFilename: string
    /** Rótulo no plural para as mensagens (ex.: "clientes"). */
    entityLabel: string
    onImportSuccess?: (result: ImportExecutionResult) => void
    /**
     * Linhas da prévia reenviadas na confirmação (padrão: nova e atualização). A importação de
     * ofertas reenvia também as "sem alteração": a oferta substitui a lista de produtos, e o
     * produto que não fosse reenviado sairia dela.
     */
    resendRow?: (row: { status: ImportRowStatus }) => boolean
}

function errorMessage(error: unknown, fallback: string) {
    if (error instanceof SpreadsheetLimitError) return error.message
    return apiErrorMessage(error, fallback)
}

export function useSpreadsheetImportWorkflow<TData = RawImportRow>({
    baseUrl,
    templateFilename,
    entityLabel,
    onImportSuccess,
    resendRow = isValidImportRow,
}: UseSpreadsheetImportWorkflowOptions) {
    const [isImporting, setIsImporting] = useState(false)
    const [previewOpen, setPreviewOpen] = useState(false)
    const [importData, setImportData] = useState<ValidatedImportRow<TData>[]>([])
    const [rawRows, setRawRows] = useState<RawImportRow[]>([])
    const [fileName, setFileName] = useState<string | undefined>()

    const onDrop = useCallback(
        async (acceptedFiles: File[]) => {
            const file = acceptedFiles[0]
            if (!file) return

            const toastId = toast.loading("Lendo planilha...")
            try {
                const rows = await parseSpreadsheetFile(file)
                if (rows.length === 0) {
                    toast.error("A planilha não tem linhas para importar.", { id: toastId })
                    return
                }
                toast.loading("Validando dados...", { id: toastId })
                const response = await api.post<ApiResponse<ImportValidationResult<TData>>>(`${baseUrl}/validate`, {
                    arquivoNome: file.name,
                    rows,
                })
                setRawRows(rows)
                setFileName(file.name)
                setImportData(response.data.data?.rows ?? [])
                setPreviewOpen(true)
                toast.dismiss(toastId)
            } catch (error) {
                toast.error(errorMessage(error, "Erro ao processar arquivo"), { id: toastId })
            }
        },
        [baseUrl],
    )

    const handleConfirmImport = useCallback(async () => {
        if (!importData.some(isValidImportRow)) return
        const validRows = importData
            .filter(resendRow)
            .map((row) => rawRows[row.linha - 2])
            .filter((row): row is RawImportRow => Boolean(row))

        setIsImporting(true)
        const toastId = toast.loading(`Importando ${entityLabel}...`)
        try {
            const response = await api.post<ApiResponse<ImportExecutionResult>>(baseUrl, {
                arquivoNome: fileName,
                rows: validRows,
            })
            const result = response.data.data ?? { criadas: 0, atualizadas: 0, recusadas: 0 }
            const gravadas = result.criadas + result.atualizadas
            if (result.recusadas > 0) {
                toast.warning(
                    `Importação concluída: ${gravadas} gravadas e ${result.recusadas} recusadas na revalidação.`,
                    { id: toastId, duration: 5000 },
                )
            } else {
                toast.success(`Sucesso! ${result.criadas} novos e ${result.atualizadas} atualizados.`, { id: toastId })
            }
            setPreviewOpen(false)
            onImportSuccess?.(result)
        } catch (error) {
            toast.error(errorMessage(error, "Erro ao importar dados"), { id: toastId })
        } finally {
            setIsImporting(false)
        }
    }, [baseUrl, entityLabel, fileName, importData, onImportSuccess, rawRows, resendRow])

    const handleDownloadTemplate = useCallback(async () => {
        try {
            const response = await api.get<ArrayBuffer>(`${baseUrl}/template`, { responseType: "arraybuffer" })
            downloadSpreadsheet(response.data, templateFilename)
            toast.info("Modelo de importação gerado")
        } catch (error) {
            toast.error(errorMessage(error, "Não foi possível baixar o modelo"))
        }
    }, [baseUrl, templateFilename])

    const dropzone = useDropzone({
        onDrop,
        accept: {
            "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet": [".xlsx"],
            "application/vnd.ms-excel": [".xls"],
        },
        maxFiles: 1,
        disabled: isImporting,
    })

    return {
        isImporting,
        previewOpen,
        setPreviewOpen,
        importData,
        /** Nome do arquivo da última planilha validada. */
        fileName,
        handleConfirmImport,
        handleDownloadTemplate,
        ...dropzone,
    }
}
