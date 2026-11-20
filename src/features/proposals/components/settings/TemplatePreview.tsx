"use client"

import { useEffect, useMemo } from "react"
import { useCompanySlug } from "@/features/companies/hooks/useCompanySlug"
import { useCurrentUser } from "@/features/users/hooks/useCurrentUser"
import { SAMPLE_ITEMS, SAMPLE_TOTAL, sampleVariables } from "../../utils/preview-sample"
import { ProposalPreview } from "../ProposalPreview"

interface TemplatePreviewProps {
    values: { texto?: string }
    /** Título da categoria escolhida (cabeçalho da prévia). */
    titulo?: string
    imageFile: File | null
    imageUrl: string | null
}

/** Prévia ao vivo do modelo sobre uma cotação de EXEMPLO, rotulada como exemplo (RF-012). */
export function TemplatePreview({ values, imageFile, imageUrl, titulo }: TemplatePreviewProps) {
    const slug = useCompanySlug()
    const { data: me } = useCurrentUser()
    const empresaNome = me?.empresas.find((item) => item.slug === slug)?.nome ?? "Sua empresa"
    const pendingUrl = useMemo(() => (imageFile ? URL.createObjectURL(imageFile) : null), [imageFile])
    useEffect(() => () => void (pendingUrl && URL.revokeObjectURL(pendingUrl)), [pendingUrl])
    const variaveis = sampleVariables({ empresaNome, filialNome: "Filial de exemplo", vendedorNome: me?.nome ?? "Vendedor" })
    return (
        <div className="space-y-1.5 xl:sticky xl:top-4 xl:self-start">
            <p className="text-sm font-medium">Prévia</p>
            <ProposalPreview texto={values.texto ?? ""} variaveis={variaveis} itens={SAMPLE_ITEMS} total={SAMPLE_TOTAL} numero="000123" versao={1} imagemUrl={pendingUrl ?? imageUrl} titulo={titulo} exemplo />
        </div>
    )
}
