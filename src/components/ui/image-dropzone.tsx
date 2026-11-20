"use client"

import { useEffect, useMemo, useState } from "react"
import { useDropzone } from "react-dropzone"
import { AnimatePresence, motion } from "framer-motion"
import { ImageUp, Loader2, Pencil, Trash2 } from "lucide-react"
import { toast } from "sonner"
import { Button } from "@/components/ui/button"
import { ConfirmDialog } from "@/components/ui/confirm-dialog"
import { cn } from "@/lib/utils"

interface ImageDropzoneProps {
    /** Imagem já gravada. */
    imageUrl: string | null
    /** Arquivo escolhido ainda não enviado. */
    pendingFile: File | null
    onSelect: (file: File) => void
    /** Remover a imagem (pede confirmação antes). */
    onRemove: () => void
    /** MIME → extensão aceita (ex.: `{ "image/png": "png" }`). */
    accept: Record<string, string>
    maxBytes: number
    /** Texto de apoio (formatos, tamanho e proporção sugerida). */
    hint: string
    rejectMessage: string
    /** Rótulo acessível do campo. */
    label: string
    /** Proporção da área (classe Tailwind `aspect-*`). */
    aspectClassName?: string
    uploading?: boolean
    disabled?: boolean
}

/**
 * Campo de imagem com arrastar e soltar (react-dropzone), prévia animada, troca e remoção
 * confirmada. Com imagem, passar o mouse (ou focar) mostra o lápis de "Trocar imagem". Generaliza o padrão do `ProductImageField` para outras telas (ex.: imagem do topo do
 * modelo de proposta).
 */
export function ImageDropzone({ imageUrl, pendingFile, onSelect, onRemove, accept, maxBytes, hint, rejectMessage, label, aspectClassName = "aspect-[16/5]", uploading, disabled }: ImageDropzoneProps) {
    const [confirming, setConfirming] = useState(false)
    const pendingUrl = useMemo(() => (pendingFile ? URL.createObjectURL(pendingFile) : null), [pendingFile])
    useEffect(() => () => void (pendingUrl && URL.revokeObjectURL(pendingUrl)), [pendingUrl])
    const preview = pendingUrl ?? imageUrl
    const { getRootProps, getInputProps, isDragActive } = useDropzone({
        multiple: false,
        disabled: disabled || uploading,
        maxSize: maxBytes,
        accept: Object.fromEntries(Object.entries(accept).map(([mime, ext]) => [mime, [`.${ext}`]])),
        onDropAccepted: ([file]) => file && onSelect(file),
        onDropRejected: () => toast.error(rejectMessage),
    })

    return (
        <div className="space-y-2">
            <div
                {...getRootProps()}
                className={cn(
                    "group relative flex w-full cursor-pointer items-center justify-center overflow-hidden rounded-lg border border-dashed bg-muted/30 text-center text-xs text-muted-foreground transition-colors hover:bg-muted/50",
                    aspectClassName,
                    isDragActive && "border-primary bg-primary/5",
                    (disabled || uploading) && "cursor-default hover:bg-muted/30",
                )}
            >
                <input {...getInputProps()} aria-label={label} />
                <AnimatePresence mode="wait" initial={false}>
                    {preview ? (
                        <motion.img
                            key={preview}
                            src={preview}
                            alt={label}
                            initial={{ opacity: 0, scale: 0.98 }}
                            animate={{ opacity: 1, scale: 1 }}
                            exit={{ opacity: 0, scale: 0.98 }}
                            transition={{ duration: 0.2 }}
                            className="h-full w-full object-cover"
                        />
                    ) : (
                        <motion.span key="vazio" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} className="flex flex-col items-center gap-2 p-4">
                            <ImageUp className="h-6 w-6" aria-hidden />
                            <span>{disabled ? "Sem imagem" : "Arraste a imagem aqui ou clique para escolher"}</span>
                        </motion.span>
                    )}
                </AnimatePresence>
                {preview && !disabled && !uploading && (
                    <span className="pointer-events-none absolute inset-0 flex flex-col items-center justify-center gap-1 bg-black/45 text-white opacity-0 transition-opacity duration-200 group-hover:opacity-100 group-focus-visible:opacity-100">
                        <Pencil className="h-5 w-5" aria-hidden />
                        <span className="text-xs font-medium">Trocar imagem</span>
                    </span>
                )}
                <AnimatePresence>
                    {uploading && (
                        <motion.span key="enviando" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} className="absolute inset-0 flex items-center justify-center bg-background/70">
                            <Loader2 className="h-6 w-6 animate-spin" aria-hidden />
                            <span className="sr-only">Enviando imagem…</span>
                        </motion.span>
                    )}
                </AnimatePresence>
            </div>
            {/* Numa coluna estreita (foto do perfil), o botão desce para a linha de baixo em vez de espremer o texto. */}
            <div className="flex flex-wrap items-center justify-between gap-x-2 gap-y-1">
                <p className="min-w-0 flex-[1_1_12rem] text-[11px] text-muted-foreground">{hint}</p>
                {preview && !disabled && (
                    <Button type="button" variant="ghost" size="sm" className="-ml-2 text-destructive hover:text-destructive" onClick={() => setConfirming(true)} disabled={uploading}>
                        <Trash2 className="mr-2 h-4 w-4" aria-hidden /> Remover imagem
                    </Button>
                )}
            </div>
            <ConfirmDialog
                open={confirming}
                onOpenChange={setConfirming}
                title="Remover a imagem?"
                description="A imagem sai deste cadastro. O que já foi gerado com ela não muda."
                confirmLabel="Remover imagem"
                variant="destructive"
                onConfirm={() => {
                    setConfirming(false)
                    onRemove()
                }}
            />
        </div>
    )
}
