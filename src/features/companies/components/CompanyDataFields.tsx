"use client"

import type { ReactNode } from "react"
import type { UseFormRegisterReturn } from "react-hook-form"
import { TextField } from "@/components/zaturno/text-field"

interface CompanyDataFieldsProps {
    nome: UseFormRegisterReturn
    slug: UseFormRegisterReturn
    errors: { nome?: string; slug?: string }
    /** Prefixo dos ids, quando a tela tem outros campos "nome" (aba Empresa do `/sign-up`). */
    idPrefix?: string
    size?: "md" | "lg"
    fieldClassName?: string
    /** Rótulo do nome (padrão "Nome"; "Nome da empresa" onde a tela também pede o nome da pessoa). */
    nomeLabel?: string
    /** Aviso abaixo do identificador (troca de slug no cadastro da administração). */
    slugNotice?: ReactNode
}

/**
 * Nome e identificador na URL da empresa: os MESMOS campos no cadastro da administração (`CompanyForm`), na aba Empresa
 * do autocadastro e em "Crie sua empresa" (ZC-11). Quem monta decide o formulário, o schema e o resto dos campos.
 */
export function CompanyDataFields({ nome, slug, errors, idPrefix, size, fieldClassName, nomeLabel = "Nome", slugNotice }: CompanyDataFieldsProps) {
    const id = (name: string) => (idPrefix ? `${idPrefix}-${name}` : name)
    return (
        <>
            <TextField id={id("nome")} label={nomeLabel} size={size} className={["sm:col-span-2", fieldClassName].filter(Boolean).join(" ")} error={errors.nome} {...nome} />
            <div className="flex flex-col gap-050 sm:col-span-2">
                <TextField id={id("slug")} label="Identificador na URL" prefix="/" size={size} className={fieldClassName} error={errors.slug} {...slug} />
                {slugNotice}
            </div>
        </>
    )
}
