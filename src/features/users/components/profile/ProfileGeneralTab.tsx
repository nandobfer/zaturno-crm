"use client"

import { useState } from "react"
import { useForm } from "react-hook-form"
import { zodResolver } from "@hookform/resolvers/zod"
import { Button } from "@/components/zaturno/button"
import { TextField } from "@/components/zaturno/text-field"
import { Field } from "@/components/crm/field"
import { PhoneInput } from "@/components/crm/phone-input"
import { ImageDropzone } from "@/components/ui/image-dropzone"
import { maskPhoneBR } from "@/lib/phone-mask"
import { MAX_PHOTO_BYTES, PHOTO_EXTENSIONS, PHOTO_INVALID } from "../../constants"
import { useMyPhoto, useSaveMyProfile } from "../../hooks/useMyProfile"
import { myProfileSchema, type MyProfileData, type MyProfileInput } from "../../schemas"
import type { CurrentUser } from "../../types"

/**
 * "Meu perfil" › Dados gerais: foto (gravada na hora), nome e celular (salvos juntos). O e-mail é o login e
 * não muda aqui. O celular fica só no CRM (WhatsApp).
 */
export function ProfileGeneralTab({ me }: { me: CurrentUser }) {
    const save = useSaveMyProfile()
    const photo = useMyPhoto()
    const [pendingFile, setPendingFile] = useState<File | null>(null)
    const values = { nome: me.nome, telefone: maskPhoneBR(me.telefone, true) }
    const form = useForm<MyProfileInput, unknown, MyProfileData>({ resolver: zodResolver(myProfileSchema), values, mode: "onChange" })
    const { errors, isDirty } = form.formState
    const submit = form.handleSubmit((dados: MyProfileData) =>
        save.mutate({ dados }, { onSuccess: (saved) => form.reset({ nome: saved.nome, telefone: maskPhoneBR(saved.telefone, true) }) }),
    )

    return (
        <div className="grid gap-6 md:grid-cols-[12rem_1fr]">
            <div className="space-y-2">
                <p className="text-body font-medium text-default">Foto</p>
                <ImageDropzone
                    label="Foto do perfil"
                    imageUrl={me.fotoUrl || null}
                    pendingFile={pendingFile}
                    accept={PHOTO_EXTENSIONS}
                    maxBytes={MAX_PHOTO_BYTES}
                    hint="JPG, PNG ou WebP, até 5 MB."
                    rejectMessage={PHOTO_INVALID}
                    aspectClassName="aspect-square"
                    uploading={photo.upload.isPending || photo.remove.isPending}
                    onSelect={(file) => {
                        setPendingFile(file)
                        photo.upload.mutate(file, { onSettled: () => setPendingFile(null) })
                    }}
                    onRemove={() => photo.remove.mutate()}
                />
            </div>

            <form className="space-y-4" onSubmit={(event) => void submit(event)} noValidate>
                <TextField id="perfil-nome" label="Nome" isRequired placeholder="Seu nome completo" error={errors.nome?.message} {...form.register("nome")} />
                <TextField id="perfil-email" label="E-mail" value={me.email} disabled readOnly helperText="O e-mail é o seu login" />
                <Field id="perfil-telefone" label="Celular (WhatsApp)" required error={errors.telefone?.message} hint="Usado no WhatsApp">
                    <PhoneInput id="perfil-telefone" placeholder="(44) 99999-0000" aria-required="true" {...form.register("telefone")} />
                </Field>
                <div className="flex justify-end gap-2">
                    <Button appearance="subtle" disabled={!isDirty || save.isPending} onClick={() => form.reset(values)}>
                        Cancelar
                    </Button>
                    <Button type="submit" appearance="primary" disabled={!isDirty} isLoading={save.isPending}>
                        Salvar alterações
                    </Button>
                </div>
            </form>
        </div>
    )
}
