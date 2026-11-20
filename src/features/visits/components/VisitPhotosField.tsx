"use client"

import { useEffect, useMemo, useRef, useState } from "react"
import { AnimatePresence, motion } from "framer-motion"
import { Camera, Loader2, X } from "lucide-react"
import { Button } from "@/components/ui/button"
import { cn } from "@/lib/utils"
import { VISIT_MAX_PHOTOS, VISIT_PHOTO_MAX_BYTES } from "../constants"
import { compressImage } from "../utils/image-compress"

interface VisitPhotosFieldProps {
    id: string
    value: Blob[]
    onChange: (value: Blob[]) => void
    /** Destaque de campo obrigatório não preenchido. */
    invalid?: boolean
    label?: string
    disabled?: boolean
}

/**
 * Fotos da visita (issue #51): câmera do aparelho ou galeria, reduzidas no aparelho antes de guardar (funciona
 * sem internet). Miniaturas entram e saem animadas; "×" remove.
 */
export function VisitPhotosField({ id, value, onChange, invalid, label = "Adicionar foto", disabled }: VisitPhotosFieldProps) {
    const input = useRef<HTMLInputElement>(null)
    const [busy, setBusy] = useState(false)
    const [error, setError] = useState<string | null>(null)
    const urls = useMemo(() => value.map((blob) => (typeof URL.createObjectURL === "function" ? URL.createObjectURL(blob) : "")), [value])
    useEffect(() => () => urls.forEach((url) => url && URL.revokeObjectURL?.(url)), [urls])

    const add = async (files: FileList | null) => {
        if (!files?.length) return
        setBusy(true)
        setError(null)
        try {
            const room = VISIT_MAX_PHOTOS - value.length
            const picked = [...files].filter((file) => file.type.startsWith("image/")).slice(0, room)
            const compressed = await Promise.all(picked.map((file) => compressImage(file)))
            const ok = compressed.filter((blob) => blob.size <= VISIT_PHOTO_MAX_BYTES)
            if (ok.length < compressed.length) setError("Algumas fotos passaram de 5 MB e ficaram de fora.")
            if (files.length > room) setError(`Até ${VISIT_MAX_PHOTOS} fotos.`)
            onChange([...value, ...ok])
        } finally {
            setBusy(false)
            if (input.current) input.current.value = ""
        }
    }

    return (
        <div className="space-y-2">
            <div className={cn("flex flex-wrap gap-2 rounded-md", invalid && "ring-1 ring-destructive ring-offset-2")}>
                <AnimatePresence initial={false}>
                    {value.map((_blob, index) => (
                        <motion.div key={urls[index] || index} initial={{ opacity: 0, scale: 0.85 }} animate={{ opacity: 1, scale: 1 }} exit={{ opacity: 0, scale: 0.85 }} transition={{ duration: 0.18 }} className="relative h-20 w-20 overflow-hidden rounded-md border bg-muted">
                            {/* eslint-disable-next-line @next/next/no-img-element -- miniatura local (blob:) da foto ainda no aparelho */}
                            {urls[index] && <img src={urls[index]} alt={`Foto ${index + 1}`} className="h-full w-full object-cover" />}
                            {!disabled && (
                                <button type="button" onClick={() => onChange(value.filter((_, i) => i !== index))} className="absolute right-1 top-1 rounded-full bg-background/90 p-0.5 shadow" aria-label={`Remover a foto ${index + 1}`}>
                                    <X className="h-3.5 w-3.5" aria-hidden />
                                </button>
                            )}
                        </motion.div>
                    ))}
                </AnimatePresence>
                {value.length < VISIT_MAX_PHOTOS && (
                    <Button type="button" variant="outline" className="h-20 w-20 flex-col gap-1 text-xs" onClick={() => input.current?.click()} disabled={disabled || busy} aria-describedby={invalid ? `${id}-erro` : undefined}>
                        {busy ? <Loader2 className="h-5 w-5 animate-spin" aria-hidden /> : <Camera className="h-5 w-5" aria-hidden />}
                        Foto
                    </Button>
                )}
            </div>
            <input ref={input} id={id} type="file" accept="image/*" capture="environment" multiple className="sr-only" aria-label={label} onChange={(event) => void add(event.target.files)} />
            {error && <p className="text-xs text-amber-700 dark:text-amber-400">{error}</p>}
        </div>
    )
}
