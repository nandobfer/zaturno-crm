"use client"

import { useDropzone } from "react-dropzone"
import { AnimatePresence, motion } from "framer-motion"
import { CheckCircle2, ExternalLink, FileUp, Loader2, RefreshCw } from "lucide-react"
import { toast } from "sonner"
import { Label } from "@/components/ui/label"
import { Progress } from "@/components/ui/progress"
import { cn } from "@/lib/utils"
import { MEDIA_RULES } from "@/features/settings/schemas/whatsapp-template.schema"
import type { MediaHeaderFormat } from "../utils/variables"

export interface HeaderMedia {
    storageKey: string
    fileName: string
    mimeType: string
}

export interface UploadedHeaderMedia extends HeaderMedia {
    fileSize: number
    /** URL local do arquivo (prévia de imagem/vídeo). */
    previewUrl: string
}

/** Upload do arquivo do cabeçalho de quem usa (campanha ou conversa): URL assinada → PUT. */
export interface HeaderMediaUploader {
    mutate: (variables: { file: File; format: MediaHeaderFormat }, options: { onSuccess: (uploaded: UploadedHeaderMedia) => void }) => void
    isPending: boolean
    progress: number | null
}

interface HeaderMediaFieldProps {
    format: MediaHeaderFormat
    value: HeaderMedia | null
    onChange: (value: HeaderMedia, uploaded: UploadedHeaderMedia) => void
    upload: HeaderMediaUploader
    /** Link "Abrir arquivo" do já enviado; `null` = sem o link. */
    href?: string | null
    /** Explicação abaixo das regras do arquivo. */
    hint: string
    "aria-label": string
    disabled?: boolean
}

const FORMAT_LABEL: Record<MediaHeaderFormat, string> = { IMAGE: "Imagem", VIDEO: "Vídeo", DOCUMENT: "Documento" }

/** Arquivo do cabeçalho de mídia do template (direto ao storage da empresa por URL assinada). */
export function HeaderMediaField({ format, value, onChange, upload, href = null, hint, "aria-label": ariaLabel, disabled }: HeaderMediaFieldProps) {
    const rule = MEDIA_RULES[format]
    const busy = upload.isPending

    const onDrop = (files: File[]) => {
        const file = files[0]
        if (!file) return
        if (!rule.mimeTypes.includes(file.type)) return void toast.error(`Tipo de arquivo não aceito: use ${rule.label}.`)
        if (file.size > rule.maxBytes) return void toast.error(`Arquivo grande demais: use ${rule.label}.`)
        upload.mutate(
            { file, format },
            {
                onSuccess: (uploaded) => {
                    onChange({ storageKey: uploaded.storageKey, fileName: uploaded.fileName, mimeType: uploaded.mimeType }, uploaded)
                    toast.success("Arquivo do cabeçalho enviado.")
                },
            },
        )
    }
    const { getRootProps, getInputProps, isDragActive } = useDropzone({ onDrop, multiple: false, disabled: disabled || busy, accept: Object.fromEntries(rule.mimeTypes.map((type) => [type, []])) })

    return (
        <div className="space-y-1.5">
            <div className="flex flex-wrap items-baseline justify-between gap-2">
                <Label>Cabeçalho: {FORMAT_LABEL[format].toLowerCase()}</Label>
                {value && href && (
                    <a href={href} target="_blank" rel="noreferrer" className="inline-flex items-center gap-1 text-xs font-medium text-primary hover:underline">
                        <ExternalLink className="h-3 w-3" aria-hidden /> Abrir arquivo
                    </a>
                )}
            </div>
            <div
                {...getRootProps()}
                className={cn(
                    "flex cursor-pointer flex-col items-center justify-center gap-1.5 rounded-md border-2 border-dashed px-4 py-5 text-center transition-colors",
                    isDragActive ? "border-primary bg-primary/5" : value ? "border-emerald-400 bg-emerald-50/50 dark:bg-emerald-950/30" : "border-[var(--crm-border-warning)] hover:border-primary/60 hover:bg-muted/40",
                    (disabled || busy) && "cursor-default opacity-80",
                )}
            >
                <input {...getInputProps()} aria-label={ariaLabel} />
                <AnimatePresence mode="wait" initial={false}>
                    <motion.div
                        key={busy ? "busy" : value ? "done" : "idle"}
                        initial={{ opacity: 0, scale: 0.96 }}
                        animate={{ opacity: 1, scale: 1 }}
                        exit={{ opacity: 0, scale: 0.96 }}
                        transition={{ duration: 0.15 }}
                        className="flex w-full flex-col items-center gap-1.5"
                    >
                        {busy ? (
                            <>
                                <Loader2 className="h-5 w-5 animate-spin text-primary" aria-hidden />
                                <p className="text-xs font-medium">Enviando arquivo…</p>
                                {upload.progress !== null && <Progress value={upload.progress} className="h-1.5 w-40" />}
                            </>
                        ) : value ? (
                            <>
                                <CheckCircle2 className="h-5 w-5 text-success" aria-hidden />
                                <p className="max-w-full truncate text-xs font-medium">{value.fileName}</p>
                                {!disabled && (
                                    <p className="inline-flex items-center gap-1 text-[11px] text-muted-foreground">
                                        <RefreshCw className="h-3 w-3" aria-hidden /> Clique ou arraste para trocar
                                    </p>
                                )}
                            </>
                        ) : (
                            <>
                                <FileUp className="h-5 w-5 text-muted-foreground" aria-hidden />
                                <p className="text-xs font-medium">{isDragActive ? "Solte o arquivo aqui" : "Arraste o arquivo ou clique para escolher"}</p>
                                <p className="text-[11px] text-muted-foreground">{rule.label}. {hint}</p>
                            </>
                        )}
                    </motion.div>
                </AnimatePresence>
            </div>
        </div>
    )
}
