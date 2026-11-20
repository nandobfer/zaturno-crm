"use client"

import { useEffect, useState } from "react"
import { AnimatePresence, motion } from "framer-motion"
import { Download, Info } from "lucide-react"
import { Button } from "@/components/ui/button"
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog"
import { Skeleton } from "@/components/ui/skeleton"
import { ErrorState } from "@/components/feedback/ErrorState"
import { fadeUp } from "@/components/motion/presets"
import { inGender } from "../../constants"
import { useDocumentPdfUrl } from "../../hooks/useDocumentPdf"
import type { ClientDocumentDto } from "../../types"
import { documentName } from "../../utils/client-history"

interface DocumentPdfDialogProps {
    doc: ClientDocumentDto | null
    onOpenChange: (open: boolean) => void
    /** `null` = sem permissão de baixar. */
    onDownload: ((doc: ClientDocumentDto) => void) | null
}

/** Aviso do modal quando o documento ainda não chegou ao cliente. */
export function notSentWarning(doc: ClientDocumentDto): string {
    if (doc.tipo === "cotacao") return "Esta cotação ainda não foi enviada ao cliente."
    const masculine = doc.categoria.artigo === "o"
    return `${masculine ? "Este" : "Esta"} ${doc.categoria.titulo.toLowerCase()} ainda não foi ${inGender("enviada", doc.categoria.artigo)} ao cliente.`
}

/** "Visualizar PDF" do histórico do cliente: o PDF num modal, com aviso quando ainda não foi enviado. */
export function DocumentPdfDialog({ doc, onOpenChange, onDownload }: DocumentPdfDialogProps) {
    const url = useDocumentPdfUrl(doc)
    const [loadedSrc, setLoadedSrc] = useState<string | null>(null)
    const src = url.data ?? null
    useEffect(() => () => {
        if (src?.startsWith("blob:")) URL.revokeObjectURL(src)
    }, [src])
    return (
        <Dialog open={Boolean(doc)} onOpenChange={onOpenChange}>
            <DialogContent className="flex h-[90vh] max-w-5xl flex-col gap-3 p-4 sm:p-6">
                {doc && (
                    <>
                        <DialogHeader className="flex-row items-center justify-between gap-3 space-y-0 pr-8">
                            <div className="min-w-0">
                                <DialogTitle className="truncate">{documentName(doc)}</DialogTitle>
                                <DialogDescription className="sr-only">PDF do documento</DialogDescription>
                            </div>
                            {onDownload && (
                                <Button type="button" size="sm" variant="outline" onClick={() => onDownload(doc)}>
                                    <Download className="mr-1.5 h-4 w-4" aria-hidden /> Baixar
                                </Button>
                            )}
                        </DialogHeader>
                        <AnimatePresence initial={false}>
                            {doc.naoEnviada && (
                                <motion.div key="nao-enviada" variants={fadeUp} initial="hidden" animate="visible" exit="exit" role="status" className="flex items-center gap-2 rounded-md border border-amber-300 bg-amber-50 px-3 py-2 text-sm text-amber-900 dark:border-amber-800 dark:bg-amber-950/40 dark:text-amber-200">
                                    <Info className="h-4 w-4 shrink-0" aria-hidden /> {notSentWarning(doc)}
                                </motion.div>
                            )}
                        </AnimatePresence>
                        <div className="relative min-h-0 flex-1 overflow-hidden rounded-md border bg-muted/30">
                            {url.isError ? (
                                <ErrorState title="Não foi possível abrir o PDF agora." onRetry={() => void url.refetch()} retryLabel="Tentar de novo" />
                            ) : (
                                <>
                                    {(!src || loadedSrc !== src) && <Skeleton className="absolute inset-0 h-full w-full" aria-label="Carregando o PDF" />}
                                    {src && <iframe key={src} src={src} title={`PDF de ${documentName(doc)}`} className="relative h-full w-full" onLoad={() => setLoadedSrc(src)} />}
                                </>
                            )}
                        </div>
                    </>
                )}
            </DialogContent>
        </Dialog>
    )
}
