"use client"

import { useEffect, useState } from "react"
import { useDropzone } from "react-dropzone"
import { AnimatePresence, motion } from "framer-motion"
import { Crop, ImageUp, Loader2 } from "lucide-react"
import { Button } from "@/components/zaturno/button"
import { ConfirmDialog } from "@/components/zaturno/confirm-dialog"
import { FieldError } from "@/components/zaturno/field"
import { cn } from "@/lib/utils"
import { COVER_MAX_BYTES, COVER_MIN_HEIGHT, COVER_MIN_WIDTH, COVER_SIZE_MESSAGE, COVER_TYPE_MESSAGE, COVER_TYPES, coverNeedsFraming } from "@/lib/companies/identity"
import { useCompanyCover, type CompanyApiTarget } from "../../hooks/useCompanies"
import type { CoverFocus } from "../../schemas"
import type { CompanyCoverDto } from "../../types"
import { CoverFramingDialog } from "./CoverFramingDialog"

const CENTER: CoverFocus = { focoX: 50, focoY: 50 }

function readImageSize(url: string): Promise<{ width: number; height: number }> {
    return new Promise((resolve, reject) => {
        const image = new Image()
        image.onload = () => resolve({ width: image.naturalWidth, height: image.naturalHeight })
        image.onerror = reject
        image.src = url
    })
}

type Framing = { kind: "new"; file: File; url: string } | { kind: "current" }

/**
 * Capa do cartão do hub (#189): JPG/PNG/WebP até 2 MB e no mínimo 1200 × 400 px, conferidos antes do envio. Fora
 * da proporção 3:1, abre o ajuste de enquadramento antes de salvar. Com capa: "Ajustar enquadramento", "Trocar"
 * e "Remover" (com confirmação). Cada ação salva na hora.
 */
export function CompanyCoverField({ target, cover, disabled }: { target: CompanyApiTarget; cover: CompanyCoverDto | null; disabled: boolean }) {
    const mutation = useCompanyCover(target)
    const [error, setError] = useState<string | null>(null)
    const [framing, setFraming] = useState<Framing | null>(null)
    const [removing, setRemoving] = useState(false)
    const newUrl = framing?.kind === "new" ? framing.url : null
    useEffect(() => () => void (newUrl && URL.revokeObjectURL(newUrl)), [newUrl])

    const accept = async (file: File) => {
        setError(null)
        const url = URL.createObjectURL(file)
        const size = await readImageSize(url).catch(() => null)
        if (!size || size.width < COVER_MIN_WIDTH || size.height < COVER_MIN_HEIGHT) {
            URL.revokeObjectURL(url)
            setError(size ? COVER_SIZE_MESSAGE : COVER_TYPE_MESSAGE)
            return
        }
        if (coverNeedsFraming(size.width, size.height)) return setFraming({ kind: "new", file, url })
        URL.revokeObjectURL(url)
        mutation.mutate({ kind: "upload", file, focus: CENTER })
    }

    const dropzone = useDropzone({
        multiple: false,
        noClick: Boolean(cover),
        noKeyboard: Boolean(cover),
        disabled: disabled || mutation.isPending,
        maxSize: COVER_MAX_BYTES,
        accept: Object.fromEntries(Object.entries(COVER_TYPES).map(([mime, ext]) => [mime, [`.${ext}`]])),
        onDropAccepted: ([file]) => file && void accept(file),
        onDropRejected: () => setError(COVER_TYPE_MESSAGE),
    })

    const saveFraming = (focus: CoverFocus) => {
        if (!framing) return
        const action = framing.kind === "new" ? { kind: "upload" as const, file: framing.file, focus } : { kind: "focus" as const, focus }
        mutation.mutate(action, { onSuccess: () => setFraming(null) })
    }

    return (
        <div className="space-y-2">
            <p className="text-sm font-medium">Capa</p>
            <div
                {...dropzone.getRootProps()}
                className={cn(
                    "relative flex aspect-[3/1] w-full items-center justify-center overflow-hidden rounded-lg border bg-muted/30 text-center text-xs text-muted-foreground",
                    cover ? "border-border" : "cursor-pointer border-dashed hover:bg-muted/50",
                    dropzone.isDragActive && "border-primary bg-primary/5",
                    disabled && "cursor-default",
                )}
            >
                <input {...dropzone.getInputProps()} aria-label="Enviar capa" />
                {cover ? (
                    // eslint-disable-next-line @next/next/no-img-element -- URL assinada do storage
                    <img src={cover.url} alt="Capa do cartão" style={{ objectPosition: `${cover.focoX}% ${cover.focoY}%` }} className="h-full w-full object-cover" />
                ) : (
                    <span className="flex flex-col items-center gap-2 p-4">
                        <ImageUp className="h-6 w-6" aria-hidden />
                        {disabled ? "Sem capa" : "Arraste a capa aqui ou clique para escolher"}
                    </span>
                )}
                <AnimatePresence>
                    {mutation.isPending && !framing && (
                        <motion.span initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} className="absolute inset-0 flex items-center justify-center bg-background/70">
                            <Loader2 className="h-6 w-6 animate-spin" aria-hidden />
                            <span className="sr-only">Enviando capa…</span>
                        </motion.span>
                    )}
                </AnimatePresence>
            </div>
            <p className="text-[11px] text-muted-foreground">JPG, PNG ou WebP até 2 MB, com pelo menos 1200 × 400 px. Aparece no topo do cartão do hub.</p>
            <FieldError id="company-cover-erro" error={error} />
            {cover && !disabled && (
                <div className="flex flex-wrap gap-2">
                    <Button size="sm" onClick={() => setFraming({ kind: "current" })} disabled={mutation.isPending}>
                        <Crop className="size-4" aria-hidden /> Ajustar enquadramento
                    </Button>
                    <Button size="sm" iconBefore="refresh-cw" onClick={dropzone.open} disabled={mutation.isPending}>
                        Trocar
                    </Button>
                    <Button size="sm" appearance="danger-subtle" iconBefore="trash-2" onClick={() => setRemoving(true)} disabled={mutation.isPending}>
                        Remover
                    </Button>
                </div>
            )}
            {framing && (
                <CoverFramingDialog
                    key={framing.kind === "new" ? framing.url : "atual"}
                    open
                    imageUrl={framing.kind === "new" ? framing.url : (cover?.url ?? null)}
                    initial={framing.kind === "new" || !cover ? CENTER : { focoX: cover.focoX, focoY: cover.focoY }}
                    saving={mutation.isPending}
                    onCancel={() => setFraming(null)}
                    onSave={saveFraming}
                />
            )}
            <ConfirmDialog
                open={removing}
                onOpenChange={setRemoving}
                title="Remover a capa?"
                description="O cartão passa a usar a cor da marca."
                confirmLabel="Remover"
                cancelLabel="Voltar"
                onConfirm={() => mutation.mutateAsync({ kind: "remove" }).then(() => undefined)}
            />
        </div>
    )
}
