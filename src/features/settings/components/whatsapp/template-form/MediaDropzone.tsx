"use client"

import { useDropzone } from "react-dropzone"
import { AnimatePresence, motion } from "framer-motion"
import { CheckCircle2, FileUp, Loader2, RefreshCw } from "lucide-react"
import { toast } from "sonner"
import { Progress } from "@/components/ui/progress"
import { apiErrorMessage } from "@/lib/api"
import { cn } from "@/lib/utils"
import { useUploadTemplateMedia } from "../../../hooks/useWhatsAppTemplates"
import { MEDIA_RULES, type MediaFormat } from "../../../schemas/whatsapp-template.schema"
import { useTemplateNumberId } from "./template-number-context"

export interface UploadedMedia {
    mediaHandle: string
    fileName: string
    mimeType: string
    previewUrl: string | null
}

interface MediaDropzoneProps {
    format: MediaFormat
    value: UploadedMedia | null
    onChange: (value: UploadedMedia) => void
    invalid?: boolean
    disabled?: boolean
}

/** Exemplo do cabeçalho de mídia: arraste ou escolha o arquivo; valida tipo e tamanho antes de enviar. */
export function MediaDropzone({ format, value, onChange, invalid, disabled }: MediaDropzoneProps) {
    const upload = useUploadTemplateMedia(useTemplateNumberId())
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
                onSuccess: (media) => {
                    onChange(media)
                    toast.success("Arquivo de exemplo enviado à Meta.")
                },
                onError: (error) => toast.error(error instanceof Error && !("isAxiosError" in error) ? error.message : apiErrorMessage(error, "Não foi possível enviar o arquivo.")),
            },
        )
    }

    const { getRootProps, getInputProps, isDragActive } = useDropzone({
        onDrop,
        multiple: false,
        disabled: disabled || busy,
        accept: Object.fromEntries(rule.mimeTypes.map((type) => [type, []])),
    })
    const done = Boolean(value?.mediaHandle)

    return (
        <div
            {...getRootProps()}
            className={cn(
                "flex cursor-pointer flex-col items-center justify-center gap-1.5 rounded-md border-2 border-dashed px-4 py-5 text-center transition-colors",
                isDragActive ? "border-primary bg-primary/5" : done ? "border-emerald-400 bg-emerald-50/50 dark:bg-emerald-950/30" : "hover:border-primary/60 hover:bg-muted/40",
                invalid && !done && "border-destructive",
                (disabled || busy) && "cursor-default opacity-80",
            )}
        >
            <input {...getInputProps()} aria-label="Arquivo de exemplo do cabeçalho" />
            <AnimatePresence mode="wait" initial={false}>
                <motion.div
                    key={busy ? "busy" : done ? "done" : "idle"}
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
                    ) : done ? (
                        <>
                            <CheckCircle2 className="h-5 w-5 text-emerald-600" aria-hidden />
                            <p className="max-w-full truncate text-xs font-medium">{value?.fileName || "Arquivo enviado"}</p>
                            <p className="inline-flex items-center gap-1 text-[11px] text-muted-foreground">
                                <RefreshCw className="h-3 w-3" aria-hidden /> Clique ou arraste para trocar
                            </p>
                        </>
                    ) : (
                        <>
                            <FileUp className="h-5 w-5 text-muted-foreground" aria-hidden />
                            <p className="text-xs font-medium">{isDragActive ? "Solte o arquivo aqui" : "Arraste o arquivo ou clique para escolher"}</p>
                            <p className="text-[11px] text-muted-foreground">{rule.label}. É o exemplo que a Meta usa na análise.</p>
                        </>
                    )}
                </motion.div>
            </AnimatePresence>
        </div>
    )
}
