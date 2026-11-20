"use client"

import { useEffect, useMemo } from "react"
import { useDropzone } from "react-dropzone"
import { AnimatePresence, motion } from "framer-motion"
import { ImageUp, Loader2, Package } from "lucide-react"
import { toast } from "sonner"
import { Button } from "@/components/zaturno/button"
import { cn } from "@/lib/utils"
import { PRODUCT_IMAGE_MAX_BYTES, PRODUCT_IMAGE_TYPES } from "../../constants"

interface ProductImageFieldProps {
    /** Imagem já gravada (edição). */
    imageUrl: string | null
    /** Arquivo escolhido ainda não enviado (cadastro: vai junto ao salvar). */
    pendingFile: File | null
    onSelect: (file: File) => void
    onRemove: () => void
    uploading?: boolean
    disabled?: boolean
}

/** Imagem do produto (PNG/JPG/WEBP até 2 MB): arrastar e soltar com prévia animada. */
export function ProductImageField({ imageUrl, pendingFile, onSelect, onRemove, uploading, disabled }: ProductImageFieldProps) {
    const pendingUrl = useMemo(() => (pendingFile ? URL.createObjectURL(pendingFile) : null), [pendingFile])
    useEffect(() => () => void (pendingUrl && URL.revokeObjectURL(pendingUrl)), [pendingUrl])
    const preview = pendingUrl ?? imageUrl
    const { getRootProps, getInputProps, isDragActive } = useDropzone({
        multiple: false,
        disabled: disabled || uploading,
        maxSize: PRODUCT_IMAGE_MAX_BYTES,
        accept: Object.fromEntries(Object.entries(PRODUCT_IMAGE_TYPES).map(([mime, ext]) => [mime, [`.${ext}`]])),
        onDropAccepted: ([file]) => file && onSelect(file),
        onDropRejected: () => toast.error("Envie uma imagem PNG, JPG ou WEBP de até 2 MB"),
    })

    return (
        <div className="space-y-2">
            <div
                {...getRootProps()}
                className={cn(
                    "relative flex aspect-square w-full cursor-pointer items-center justify-center overflow-hidden rounded-lg border border-dashed bg-muted/30 text-center text-xs text-muted-foreground transition-colors hover:bg-muted/50",
                    isDragActive && "border-primary bg-primary/5",
                    (disabled || uploading) && "cursor-default hover:bg-muted/30",
                )}
            >
                <input {...getInputProps()} aria-label="Enviar imagem do produto" />
                <AnimatePresence mode="wait" initial={false}>
                    {preview ? (
                        <motion.img
                            key={preview}
                            src={preview}
                            alt="Imagem do produto"
                            initial={{ opacity: 0, scale: 0.97 }}
                            animate={{ opacity: 1, scale: 1 }}
                            exit={{ opacity: 0, scale: 0.97 }}
                            transition={{ duration: 0.2 }}
                            className="h-full w-full object-contain"
                        />
                    ) : (
                        <motion.span key="vazio" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} className="flex flex-col items-center gap-2 p-4">
                            {disabled ? <Package className="h-8 w-8" aria-hidden /> : <ImageUp className="h-6 w-6" aria-hidden />}
                            <span>{disabled ? "Sem imagem" : "Arraste a imagem aqui ou clique para escolher"}</span>
                        </motion.span>
                    )}
                </AnimatePresence>
                <AnimatePresence>
                    {uploading && (
                        <motion.span
                            key="enviando"
                            initial={{ opacity: 0 }}
                            animate={{ opacity: 1 }}
                            exit={{ opacity: 0 }}
                            className="absolute inset-0 flex items-center justify-center bg-background/70"
                        >
                            <Loader2 className="h-6 w-6 animate-spin" aria-hidden />
                            <span className="sr-only">Enviando imagem…</span>
                        </motion.span>
                    )}
                </AnimatePresence>
            </div>
            {preview && !disabled && (
                <Button appearance="danger-subtle" size="sm" iconBefore="trash-2" fullWidth onClick={onRemove} disabled={uploading}>
                    Remover imagem
                </Button>
            )}
            {!preview && !disabled && <p className="text-center text-[11px] text-muted-foreground">PNG, JPG ou WEBP até 2 MB</p>}
        </div>
    )
}
