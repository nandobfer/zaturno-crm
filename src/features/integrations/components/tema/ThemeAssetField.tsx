"use client"

import { useState } from "react"
import { useDropzone } from "react-dropzone"
import { AnimatePresence, motion } from "framer-motion"
import { ImageUp, Loader2 } from "lucide-react"
import { toast } from "sonner"
import { Button } from "@/components/zaturno/button"
import { ConfirmDialog } from "@/components/zaturno/confirm-dialog"
import { HelperMessage } from "@/components/zaturno/field"
import { cn } from "@/lib/utils"
import { PLATFORM_ASSET_INFO, PLATFORM_ASSET_MAX_BYTES, PLATFORM_ASSET_TYPES, type PlatformAsset } from "@/lib/platform-theme/assets"
import { useResetPlatformAsset, useUploadPlatformAsset } from "@/features/platform-theme/hooks/usePlatformThemeSettings"
import type { PlatformAssetDto } from "@/features/platform-theme/types"

/** Fundo da amostra: as versões claras sobre o escuro, as de fundo claro sobre o branco. */
const onLight = (asset: PlatformAsset) => Boolean(PLATFORM_ASSET_INFO[asset].lightOf)

/**
 * Um arquivo de marca da plataforma, no padrão do logo da empresa: a imagem atual (enviada ou de fábrica),
 * arrastar/escolher para trocar (salva na hora) e "Restaurar padrão" com confirmação.
 */
export function ThemeAssetField({ asset, value, fallbackUrl, canEdit }: { asset: PlatformAsset; value: PlatformAssetDto; fallbackUrl: string; canEdit: boolean }) {
    const info = PLATFORM_ASSET_INFO[asset]
    const upload = useUploadPlatformAsset(asset)
    const reset = useResetPlatformAsset(asset)
    const [confirming, setConfirming] = useState(false)
    const busy = upload.isPending || reset.isPending
    // Versão para fundo claro sem envio próprio, com a principal enviada: a principal escurecida.
    const src = value.url ?? fallbackUrl
    const darkened = value.url === null
    const dropzone = useDropzone({
        multiple: false,
        noClick: true,
        noKeyboard: true,
        disabled: !canEdit || busy,
        maxSize: PLATFORM_ASSET_MAX_BYTES,
        accept: Object.fromEntries(Object.entries(PLATFORM_ASSET_TYPES).map(([mime, ext]) => [mime, [`.${ext}`]])),
        onDropAccepted: ([file]) => file && upload.mutate(file),
        onDropRejected: () => toast.error("Envie uma imagem PNG, JPG, SVG ou WEBP de até 1 MB"),
    })

    return (
        <div className="flex flex-col gap-050" data-testid={`platform-asset-${asset}`}>
            <p className="text-heading-xsmall text-default">{info.label}</p>
            <div
                {...dropzone.getRootProps()}
                data-theme={onLight(asset) ? "light" : "dark"}
                className={cn(
                    "relative flex h-28 w-full items-center justify-center overflow-hidden rounded-lg border border-default",
                    onLight(asset) ? "bg-white" : "bg-[var(--zaturno-painel)]",
                    dropzone.isDragActive && "border-focused",
                )}
            >
                <input {...dropzone.getInputProps()} aria-label={`Enviar ${info.label.toLowerCase()}`} />
                {/* eslint-disable-next-line @next/next/no-img-element -- arquivo da rota pública ou de public/brand */}
                <img src={src} alt={info.label} className={cn("max-h-full max-w-full object-contain p-4", darkened && "brightness-0")} />
                <AnimatePresence>
                    {busy && (
                        <motion.span initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} className="absolute inset-0 flex items-center justify-center bg-black/50 text-white">
                            <Loader2 className="h-6 w-6 animate-spin" aria-hidden />
                            <span className="sr-only">Salvando arquivo…</span>
                        </motion.span>
                    )}
                </AnimatePresence>
            </div>
            <HelperMessage>
                {info.description} {value.personalizado ? "Arquivo enviado." : darkened ? "Usando o logo principal escurecido." : "Usando o arquivo de fábrica."}
            </HelperMessage>
            {canEdit && (
                <div className="flex flex-wrap gap-2">
                    <Button size="sm" iconBefore={ImageUp} onClick={dropzone.open} disabled={busy}>
                        {value.personalizado ? "Trocar" : "Enviar"}
                    </Button>
                    {value.personalizado && (
                        <Button size="sm" appearance="subtle" onClick={() => setConfirming(true)} disabled={busy}>
                            Restaurar padrão
                        </Button>
                    )}
                </div>
            )}
            <ConfirmDialog
                open={confirming}
                onOpenChange={setConfirming}
                title={`Restaurar ${info.label.toLowerCase()}?`}
                description="O arquivo enviado é apagado e volta a valer o de fábrica, para todos, na hora."
                confirmLabel="Restaurar padrão"
                onConfirm={async () => {
                    await reset.mutateAsync()
                }}
                errorMessage="Não foi possível restaurar. Tente novamente."
            />
        </div>
    )
}
