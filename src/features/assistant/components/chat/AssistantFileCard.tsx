"use client"

import { motion, useReducedMotion } from "framer-motion"
import { toast } from "sonner"
import { Download, FileText, Loader2 } from "lucide-react"
import { Button } from "@/components/ui/button"
import { useReportDownload } from "../../hooks/useReportDownload"
import type { AssistantFileRef } from "../../types"

/** Tamanho do arquivo em pt-BR (KB/MB). */
export function fileSizeLabel(bytes: number): string {
    if (!bytes) return ""
    if (bytes < 1024) return `${bytes} B`
    if (bytes < 1024 * 1024) return `${Math.max(1, Math.round(bytes / 1024))} KB`
    return `${(bytes / (1024 * 1024)).toLocaleString("pt-BR", { maximumFractionDigits: 1 })} MB`
}

/**
 * Cartão do arquivo gerado na conversa (relatório em PDF, ZC-30): nome, tamanho e páginas, com Baixar. O download
 * pede a URL assinada à rota autenticada na hora do clique; nenhum link ou termo técnico fica no chat.
 */
export function AssistantFileCard({ file }: { file: AssistantFileRef }) {
    const reduceMotion = useReducedMotion() ?? false
    const { download, downloading } = useReportDownload(file)
    const details = [fileSizeLabel(file.tamanho), file.paginas ? `${file.paginas} ${file.paginas === 1 ? "página" : "páginas"}` : null, "PDF"].filter(Boolean).join(" · ")
    const handleDownload = async () => {
        try {
            const result = await download()
            if (result.error) throw result.error
        } catch {
            toast.error("Não consegui preparar o download agora. Tente novamente em instantes.")
        }
    }
    return (
        <motion.div
            initial={reduceMotion ? undefined : { opacity: 0, y: 6 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.2, ease: "easeOut" }}
            className="flex items-center gap-2.5 rounded-lg border border-primary/30 bg-primary/5 px-2.5 py-2"
            data-testid="assistant-file-card"
        >
            <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-md bg-primary/15 text-primary" aria-hidden>
                <FileText className="h-4 w-4" />
            </span>
            <span className="min-w-0 flex-1">
                <span className="block truncate text-sm text-foreground" title={file.nome}>
                    {file.nome}
                </span>
                <span className="block text-[11px] text-muted-foreground">{details}</span>
            </span>
            <Button type="button" size="sm" variant="outline" className="h-7 shrink-0 gap-1 px-2 text-[11px]" disabled={downloading} onClick={() => void handleDownload()}>
                {downloading ? <Loader2 className="h-3 w-3 animate-spin" aria-hidden /> : <Download className="h-3 w-3" aria-hidden />}
                Baixar
            </Button>
        </motion.div>
    )
}
