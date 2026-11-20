"use client"

import { useState } from "react"
import { AnimatePresence, motion } from "framer-motion"
import { Loader2, Plus } from "lucide-react"
import { toast } from "sonner"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { apiErrorMessage } from "@/lib/api"
import { normalizeSearch } from "@/features/clients/utils/search"
import { useCustomFieldSettings, useUpdateCustomField } from "@/features/custom-fields/hooks/useCustomFields"

const MAX_LENGTH = 60

/** Erro da nova família (vazio, longo ou repetida sem acento/caixa) ou `null`. */
export function newFamilyError(value: string, existing: readonly string[]): string | null {
    const name = value.trim()
    if (name.length < 2) return "Escreva o nome da família"
    if (name.length > MAX_LENGTH) return `Use até ${MAX_LENGTH} caracteres`
    if (existing.some((option) => normalizeSearch(option) === normalizeSearch(name))) return "Essa família já existe"
    return null
}

/**
 * "Nova família" na aba Conhecimento: acrescenta uma opção ao atributo que define a família (o
 * mesmo `PATCH` de Configurações › Produtos, com `settings.products.manage`). A família nova entra
 * na lista de fichas como "Sem ficha".
 */
export function NewFamilyForm({ chave }: { chave: string }) {
    const settings = useCustomFieldSettings("produtos")
    const update = useUpdateCustomField("produtos")
    const [open, setOpen] = useState(false)
    const [value, setValue] = useState("")
    const [touched, setTouched] = useState(false)
    const field = settings.data?.campos.find((item) => item.chave === chave && !item.arquivado) ?? null
    const error = field ? newFamilyError(value, field.opcoes) : null

    const submit = async () => {
        setTouched(true)
        if (!field || error) return
        const name = value.trim()
        try {
            await update.mutateAsync({ id: field.id, input: { opcoes: [...field.opcoes, name] } })
            toast.success(`Família "${name}" criada. Escreva a ficha dela.`)
            setValue("")
            setTouched(false)
            setOpen(false)
        } catch (failure) {
            toast.error(apiErrorMessage(failure, "Não foi possível criar a família."))
        }
    }

    if (!field) return null
    return (
        <div className="mt-3 border-t pt-3">
            <AnimatePresence mode="wait" initial={false}>
                {open ? (
                    <motion.form
                        key="form"
                        initial={{ opacity: 0, y: -4 }}
                        animate={{ opacity: 1, y: 0 }}
                        exit={{ opacity: 0, y: -4 }}
                        transition={{ duration: 0.18 }}
                        className="space-y-1.5"
                        onSubmit={(event) => {
                            event.preventDefault()
                            void submit()
                        }}
                    >
                        <label htmlFor="nova-familia" className="text-sm font-medium">
                            Nova família de {field.rotulo}
                        </label>
                        <div className="flex gap-2">
                            <Input id="nova-familia" autoFocus value={value} maxLength={MAX_LENGTH + 10} onChange={(event) => setValue(event.target.value)} onBlur={() => setTouched(true)} aria-invalid={touched && Boolean(error)} placeholder="Ex.: Acompanhamentos" className="flex-1" />
                            <Button type="submit" size="sm" disabled={update.isPending || Boolean(error)}>
                                {update.isPending ? <Loader2 className="h-4 w-4 animate-spin" aria-hidden /> : <Plus className="h-4 w-4" aria-hidden />} Adicionar
                            </Button>
                            <Button type="button" size="sm" variant="ghost" onClick={() => setOpen(false)} disabled={update.isPending}>
                                Cancelar
                            </Button>
                        </div>
                        <AnimatePresence initial={false}>
                            {touched && error && (
                                <motion.p key="erro" initial={{ opacity: 0, height: 0 }} animate={{ opacity: 1, height: "auto" }} exit={{ opacity: 0, height: 0 }} className="text-xs text-destructive">
                                    {error}
                                </motion.p>
                            )}
                        </AnimatePresence>
                    </motion.form>
                ) : (
                    <motion.div key="button" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} transition={{ duration: 0.15 }}>
                        <Button type="button" size="sm" variant="outline" className="gap-1.5" onClick={() => setOpen(true)}>
                            <Plus className="h-4 w-4" aria-hidden /> Nova família
                        </Button>
                    </motion.div>
                )}
            </AnimatePresence>
        </div>
    )
}
