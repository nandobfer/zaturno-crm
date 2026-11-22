"use client"

import { useState } from "react"
import { Skeleton } from "@/components/zaturno/skeleton"
import { ErrorState } from "@/components/feedback/ErrorState"
import { apiErrorMessage } from "@/lib/api"
import { CompanyFieldsSection } from "@/features/custom-fields/components/settings/CompanyFieldsSection"
import { CustomFieldFormDialog } from "@/features/custom-fields/components/settings/CustomFieldFormDialog"
import { useCustomFieldSettings, useCustomFieldsRealtime } from "@/features/custom-fields/hooks/useCustomFields"
import type { CustomFieldDto } from "@/features/custom-fields/types"

/**
 * Atributos do produto (campos personalizados com entidade `produtos`): o que importa no ramo para
 * filtrar e comparar produtos (no piloto: medida, posição, linha). Criar, editar, arquivar/restaurar
 * e ordenar; os valores ficam em "Informações adicionais" no cadastro; o Agente Vendedor usa os não
 * internos. Usado em Configurações › Produtos e na aba Conhecimento do Agente Vendedor.
 */
export function ProductAttributesSection({ canManage }: { canManage: boolean }) {
    const { data, isLoading, isError, error, refetch } = useCustomFieldSettings("produtos")
    useCustomFieldsRealtime()
    const [editing, setEditing] = useState<CustomFieldDto | "novo" | null>(null)

    if (isLoading)
        return (
            <div aria-busy="true">
                <Skeleton shape="rect" className="h-40" />
            </div>
        )
    if (isError || !data) {
        return (
            <div className="rounded-md border bg-card">
                <ErrorState title="Não foi possível carregar os atributos" description={apiErrorMessage(error, "Tente novamente em instantes.")} onRetry={() => void refetch()} />
            </div>
        )
    }
    const ativos = data.campos.filter((field) => !field.arquivado).length
    return (
        <>
            <CompanyFieldsSection
                entidade="produtos"
                title="Atributos do produto"
                description={
                    <>
                        O que importa no seu ramo para filtrar e comparar produtos (medida, linha, aplicação…), preenchido em “Informações adicionais” no cadastro, na planilha e pela fonte. Atributos internos nunca vão ao Agente Atendente. {ativos} de {data.limite} atributos ativos.
                        {!canManage && " Para criar ou alterar atributos, é preciso a permissão de gerenciar as configurações de produtos."}
                    </>
                }
                emptyDescription="Crie atributos como medida, linha ou aplicação"
                fields={data.campos}
                full={ativos >= data.limite}
                fonte={null}
                canManage={canManage}
                onEdit={setEditing}
            />
            <CustomFieldFormDialog open={editing !== null} onOpenChange={(open) => !open && setEditing(null)} field={editing && editing !== "novo" ? editing : undefined} source={null} entidade="produtos" />
        </>
    )
}
