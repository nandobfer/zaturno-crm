"use client"

import { useRef, useState } from "react"
import { toast } from "sonner"
import { Button } from "@/components/zaturno/button"
import { Label } from "@/components/zaturno/field"
import { apiErrorMessage } from "@/lib/api"
import { CourseCover } from "./CourseCover"

interface CoverUploadFieldProps {
    label: string
    url: string | null
    /** Há imagem enviada (senão vale a capa automática). */
    uploaded: boolean
    /** Texto quando vale a capa automática ("Usa a capa da primeira aula publicada."). */
    automaticText: string
    resetLabel: string
    onUpload: (file: File) => Promise<void>
    onReset: () => Promise<void>
    disabled?: boolean
}

/** Capa com "Enviar outra imagem" (JPG ou PNG) e a volta para a capa automática. Grava na hora. */
export function CoverUploadField({ label, url, uploaded, automaticText, resetLabel, onUpload, onReset, disabled }: CoverUploadFieldProps) {
    const input = useRef<HTMLInputElement>(null)
    const [busy, setBusy] = useState(false)

    async function run(action: () => Promise<void>) {
        setBusy(true)
        try {
            await action()
        } catch (error) {
            toast.error(apiErrorMessage(error, "Não foi possível atualizar a capa."))
        } finally {
            setBusy(false)
        }
    }

    return (
        <div className="space-y-2">
            <Label>{label}</Label>
            <div className="flex flex-wrap items-center gap-4">
                <CourseCover url={url} className="w-44" />
                <div className="space-y-2">
                    {!uploaded && <p className="text-body text-subtle">{automaticText}</p>}
                    <div className="flex flex-wrap gap-2">
                        <Button size="sm" iconBefore="upload" isLoading={busy} disabled={disabled} onClick={() => input.current?.click()}>
                            Enviar outra imagem
                        </Button>
                        {uploaded && (
                            <Button size="sm" appearance="subtle" iconBefore="rotate-ccw" disabled={disabled || busy} onClick={() => void run(onReset)}>
                                {resetLabel}
                            </Button>
                        )}
                    </div>
                    <p className="text-body text-subtle">JPG ou PNG de até 5 MB.</p>
                </div>
            </div>
            <input
                ref={input}
                type="file"
                accept="image/jpeg,image/png"
                className="sr-only"
                tabIndex={-1}
                aria-label={`${label}: escolher imagem`}
                onChange={(event) => {
                    const file = event.target.files?.[0]
                    event.target.value = ""
                    if (file) void run(() => onUpload(file))
                }}
            />
        </div>
    )
}
