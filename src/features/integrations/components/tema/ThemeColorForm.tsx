"use client"

import { useState } from "react"
import { useForm, useWatch } from "react-hook-form"
import { zodResolver } from "@hookform/resolvers/zod"
import { z } from "zod"
import { AnimatePresence, motion } from "framer-motion"
import { Alert } from "@/components/zaturno/alert"
import { Button } from "@/components/zaturno/button"
import { ConfirmDialog } from "@/components/zaturno/confirm-dialog"
import { Label } from "@/components/zaturno/field"
import { TextField } from "@/components/zaturno/text-field"
import { DEFAULT_PLATFORM_PRIMARY, derivePlatformTheme } from "@/lib/platform-theme/derive"
import { platformThemeColorSchema } from "@/features/platform-theme/schemas"
import { useSavePlatformThemeColor } from "@/features/platform-theme/hooks/usePlatformThemeSettings"
import type { PlatformThemeSettingsDto } from "@/features/platform-theme/types"
import { ThemePreview } from "./ThemePreview"

/** O mesmo campo da API, sem o `null` (a cor de fábrica é escolhida pelo valor, e salva como `null`). */
const formSchema = z.object({ primaria: platformThemeColorSchema.shape.primaria.unwrap() })
type FormValues = { primaria: string }

const noticeMotion = { initial: { opacity: 0, y: -4 }, animate: { opacity: 1, y: 0 }, exit: { opacity: 0, y: -4 }, transition: { duration: 0.18 } }

const isHex = (value: string) => /^#[0-9a-f]{6}$/i.test(value.trim())

/**
 * Cor primária da plataforma: seletor + hexadecimal, a prévia com a cor ainda não salva, "Voltar ao padrão",
 * "Desfazer" e "Salvar" (com confirmação: vale para todos na hora). A cor de fábrica é salva como `null`.
 */
export function ThemeColorForm({ settings, canEdit }: { settings: PlatformThemeSettingsDto; canEdit: boolean }) {
    const saved = settings.primaria ?? DEFAULT_PLATFORM_PRIMARY
    const form = useForm<FormValues>({ resolver: zodResolver(formSchema), defaultValues: { primaria: saved }, mode: "onChange" })
    const save = useSavePlatformThemeColor()
    const [confirming, setConfirming] = useState(false)
    const value = useWatch({ control: form.control, name: "primaria" })
    const preview = isHex(value) ? value.toUpperCase() : saved
    const dirty = value.trim().toUpperCase() !== saved
    const adjusted = derivePlatformTheme(preview).adjusted
    const changed = { shouldDirty: true, shouldValidate: true } as const
    const error = form.formState.errors.primaria?.message

    const requestSave = form.handleSubmit(() => setConfirming(true))
    // Enter no hexadecimal: pede o salvar da cor, e nunca envia o formulário da integração em volta.
    const onHexKeyDown = (event: React.KeyboardEvent<HTMLInputElement>) => {
        if (event.key !== "Enter") return
        event.preventDefault()
        if (canEdit && dirty && !error) void requestSave()
    }

    const persist = async () => {
        const primaria = preview === DEFAULT_PLATFORM_PRIMARY ? null : preview
        await save.mutateAsync({ primaria, version: settings.version })
    }

    return (
        // Sem <form>: o card fica dentro do formulário da integração (form aninhado é HTML inválido, e o Salvar enviava
        // o formulário da página por GET, recarregando a tela sem gravar a cor).
        <div role="group" aria-label="Cor da plataforma" className="flex flex-col gap-5">
            <fieldset disabled={!canEdit || save.isPending} className="flex flex-col gap-050">
                <Label aria-hidden>Cor primária</Label>
                <div className="flex items-start gap-2">
                    <input
                        type="color"
                        aria-label="Escolher a cor primária"
                        value={preview.toLowerCase()}
                        onChange={(event) => form.setValue("primaria", event.target.value.toUpperCase(), changed)}
                        className="h-9 w-12 shrink-0 cursor-pointer rounded-md border border-input bg-transparent"
                    />
                    <TextField
                        id="tema-primaria"
                        label="Cor primária"
                        isLabelHidden
                        className="min-w-0 flex-1"
                        helperText={`Botões, links, item ativo e o neon da entrada. Todas as outras cores saem dela. De fábrica: ${DEFAULT_PLATFORM_PRIMARY}.`}
                        error={error}
                        {...form.register("primaria")}
                        onKeyDown={onHexKeyDown}
                    />
                </div>
            </fieldset>

            <AnimatePresence initial={false}>
                {adjusted && (
                    <motion.div key="ajustada" {...noticeMotion}>
                        <Alert appearance="information" title="Cor ajustada para leitura">
                            O destaque do tema Escuro ficou mais claro que a cor escolhida para o texto sobre ele ter contraste de 4,5:1.
                        </Alert>
                    </motion.div>
                )}
            </AnimatePresence>

            <ThemePreview primaria={preview} />

            {canEdit && (
                <div className="flex flex-wrap justify-end gap-2">
                    <Button onClick={() => form.setValue("primaria", DEFAULT_PLATFORM_PRIMARY, changed)} disabled={preview === DEFAULT_PLATFORM_PRIMARY || save.isPending}>
                        Voltar ao padrão
                    </Button>
                    <Button onClick={() => form.reset({ primaria: saved })} disabled={!dirty || save.isPending}>
                        Desfazer
                    </Button>
                    <Button appearance="primary" isLoading={save.isPending} disabled={!dirty || Boolean(error)} onClick={() => void requestSave()}>
                        Salvar
                    </Button>
                </div>
            )}

            <ConfirmDialog
                open={confirming}
                onOpenChange={setConfirming}
                title="Aplicar a nova cor?"
                description="A cor vale na hora para todos: entrada, hub, administração e as empresas sem cor própria. As telas abertas se atualizam sozinhas."
                confirmLabel="Aplicar cor"
                appearance="primary"
                onConfirm={persist}
                errorMessage="Não foi possível salvar. Tente novamente."
            />
        </div>
    )
}
