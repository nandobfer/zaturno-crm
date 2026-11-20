"use client"

import { useCallback, useState } from "react"
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query"
import { toast } from "sonner"
import { api, apiErrorMessage } from "@/lib/api"
import type { ApiResponse } from "@/lib/types/api"
import { useCompanySlug } from "@/features/companies/hooks/useCompanySlug"
import { unwrapApi } from "@/features/clients/hooks/useClients"
import { brasiliaDay } from "@/features/offers/constants"
import { downloadSpreadsheet, SpreadsheetLimitError } from "@/features/spreadsheet-import/utils/spreadsheet"
import type { PriceImportBody } from "../schemas"
import type { PriceImportHistoryDto, PriceImportPreviewDto, PriceImportResultDto } from "../types"
import { readPriceWorkbook } from "../utils/price-sheet"
import { dayLabel, ufLabel } from "../utils/price-groups"
import { productKeys } from "./useProducts"

const historyKey = (slug: string) => [...productKeys.all(slug), "price-imports"] as const

/** Histórico das importações da tabela de preços (a confirmação e o cancelamento o atualizam). */
export function usePriceImportHistory(enabled: boolean) {
    const slug = useCompanySlug()
    return useQuery({
        queryKey: historyKey(slug),
        queryFn: async () => unwrapApi((await api.get<ApiResponse<PriceImportHistoryDto[]>>(`/${slug}/products/price-imports`)).data),
        enabled: Boolean(slug) && enabled,
    })
}

export function useCancelPriceImport() {
    const slug = useCompanySlug()
    const queryClient = useQueryClient()
    return useMutation({
        mutationFn: async (id: string) => unwrapApi((await api.delete<ApiResponse<PriceImportHistoryDto>>(`/${slug}/products/price-imports/${id}`)).data),
        onSuccess: (item) => {
            void queryClient.invalidateQueries({ queryKey: productKeys.all(slug) })
            toast.success(`Importação de ${dayLabel(item.vigenteDesde)} cancelada: os preços dela saíram dos produtos`)
        },
        onError: (error) => toast.error(apiErrorMessage(error, "Não foi possível cancelar a importação")),
    })
}

const readError = (error: unknown, fallback: string) => (error instanceof SpreadsheetLimitError ? error.message : apiErrorMessage(error, fallback))

/**
 * Fluxo da importação: data de início → arquivo (lido no navegador, classificado no servidor) →
 * prévia com as UFs marcadas → confirmação. Trocar a data ou o arquivo volta ao começo.
 */
export function usePriceImportWorkflow(onDone: () => void) {
    const slug = useCompanySlug()
    const queryClient = useQueryClient()
    const [vigenteDesde, setVigenteDesde] = useState(() => brasiliaDay(new Date()))
    const [upload, setUpload] = useState<{ arquivoNome: string; abas: PriceImportBody["abas"] } | null>(null)
    const [preview, setPreview] = useState<PriceImportPreviewDto | null>(null)
    const [ufs, setUfs] = useState<string[]>([])

    const reset = useCallback(() => {
        setUpload(null)
        setPreview(null)
        setUfs([])
    }, [])

    const validate = useMutation({
        mutationFn: async (file: File) => {
            const abas = await readPriceWorkbook(file)
            const body = { arquivoNome: file.name, vigenteDesde, abas }
            const result = unwrapApi((await api.post<ApiResponse<PriceImportPreviewDto>>(`/${slug}/products/price-imports/validate`, body)).data)
            return { upload: { arquivoNome: file.name, abas }, result }
        },
        onSuccess: ({ upload: next, result }) => {
            setUpload(next)
            setPreview(result)
            setUfs(result.abas.filter((aba) => aba.uf && aba.totais.nova + aba.totais.atualizacao > 0).map((aba) => aba.uf!))
        },
        onError: (error) => toast.error(readError(error, "Não foi possível ler a planilha")),
    })

    const confirm = useMutation({
        mutationFn: async () => unwrapApi((await api.post<ApiResponse<PriceImportResultDto>>(`/${slug}/products/price-imports`, { ...upload!, vigenteDesde, ufs })).data),
        onSuccess: (result) => {
            void queryClient.invalidateQueries({ queryKey: productKeys.all(slug) })
            void queryClient.invalidateQueries({ queryKey: ["offers", slug] })
            const where = result.ufs.map(ufLabel).join(", ")
            toast.success(result.agendada ? `${result.gravadas} preços agendados para ${dayLabel(vigenteDesde)} (${where})` : `${result.gravadas} preços gravados (${where})`)
            reset()
            onDone()
        },
        onError: (error) => toast.error(apiErrorMessage(error, "Não foi possível importar a tabela")),
    })

    const downloadTemplate = useCallback(async () => {
        try {
            const response = await api.get<ArrayBuffer>(`/${slug}/products/price-imports/template`, { responseType: "arraybuffer" })
            downloadSpreadsheet(response.data, "modelo-tabela-de-precos.xlsx")
        } catch (error) {
            toast.error(apiErrorMessage(error, "Não foi possível baixar o modelo"))
        }
    }, [slug])

    return {
        vigenteDesde,
        setVigenteDesde,
        arquivoNome: upload?.arquivoNome ?? "",
        preview,
        ufs,
        toggleUf: (uf: string) => setUfs((current) => (current.includes(uf) ? current.filter((item) => item !== uf) : [...current, uf])),
        readFile: (file: File) => validate.mutate(file),
        isReading: validate.isPending,
        confirm: () => confirm.mutate(),
        isConfirming: confirm.isPending,
        reset,
        downloadTemplate,
    }
}
