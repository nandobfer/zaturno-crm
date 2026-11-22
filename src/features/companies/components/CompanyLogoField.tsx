"use client"

import { useDropzone } from "react-dropzone"
import { AnimatePresence, motion } from "framer-motion"
import { ImageUp, Loader2 } from "lucide-react"
import { toast } from "sonner"
import { Button } from "@/components/zaturno/button"
import { cn } from "@/lib/utils"
import { LOGO_MAX_BYTES, LOGO_TYPES } from "../schemas"
import { useUploadCompanyLogo, type CompanyApiTarget } from "../hooks/useCompanies"

interface CompanyLogoFieldProps {
    target: CompanyApiTarget
    logoUrl: string | null
    disabled?: boolean
}

/**
 * Logo da empresa (PNG/JPG/SVG/WEBP até 1 MB, storage S3), no mesmo estilo da capa (#189): sem logo, a área para
 * arrastar ou escolher; com logo, a imagem no campo e "Trocar". Salva na hora.
 */
export function CompanyLogoField({ target, logoUrl, disabled }: CompanyLogoFieldProps) {
    const upload = useUploadCompanyLogo(target)
    const dropzone = useDropzone({
        multiple: false,
        noClick: Boolean(logoUrl),
        noKeyboard: Boolean(logoUrl),
        disabled: disabled || upload.isPending,
        maxSize: LOGO_MAX_BYTES,
        accept: Object.fromEntries(Object.entries(LOGO_TYPES).map(([mime, ext]) => [mime, [`.${ext}`]])),
        onDropAccepted: ([file]) => file && upload.mutate(file),
        onDropRejected: () => toast.error("Envie uma imagem PNG, JPG, SVG ou WEBP de até 1 MB"),
    })

    return (
        <div className="space-y-2">
            <div
                {...dropzone.getRootProps()}
                className={cn(
                    "relative flex h-32 w-full items-center justify-center overflow-hidden rounded-lg border text-center text-xs text-muted-foreground",
                    logoUrl ? "border-border bg-white" : "cursor-pointer border-dashed bg-muted/30 hover:bg-muted/50",
                    dropzone.isDragActive && "border-primary bg-primary/5",
                    disabled && "cursor-default",
                )}
            >
                <input {...dropzone.getInputProps()} aria-label="Enviar logo" />
                {logoUrl ? (
                    // eslint-disable-next-line @next/next/no-img-element -- URL assinada do storage
                    <img src={logoUrl} alt="Logo da empresa" className="h-full w-full object-contain p-4" />
                ) : (
                    <span className="flex flex-col items-center gap-2 p-4">
                        <ImageUp className="h-6 w-6" aria-hidden />
                        {disabled ? "Sem logo" : "Arraste o logo aqui ou clique para escolher"}
                    </span>
                )}
                <AnimatePresence>
                    {upload.isPending && (
                        <motion.span initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} className="absolute inset-0 flex items-center justify-center bg-background/70">
                            <Loader2 className="h-6 w-6 animate-spin" aria-hidden />
                            <span className="sr-only">Enviando logo…</span>
                        </motion.span>
                    )}
                </AnimatePresence>
            </div>
            {logoUrl && !disabled && (
                <Button size="sm" iconBefore="refresh-cw" onClick={dropzone.open} disabled={upload.isPending}>
                    Trocar
                </Button>
            )}
        </div>
    )
}
