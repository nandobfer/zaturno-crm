"use client"

import { ChevronsUpDown, RefreshCw } from "lucide-react"
import { useQueryClient } from "@tanstack/react-query"
import { Button } from "@/components/zaturno/button"
import { SearchPicker } from "@/components/crm/search-picker"
import { apiErrorMessage } from "@/lib/api"
import type { AiModelDto, AiProviderId } from "@/lib/ai/providers"
import { TRANSCRIPTION_MODE_GROUPS } from "../constants"
import { aiKeys, useAiModels, useTranscriptionModels, type AiModelKind } from "../hooks/useAi"
import type { TranscriptionModelOption } from "../utils/transcription-models"

interface ModelPickerProps<T extends AiModelDto = AiModelDto> {
    id: string
    provider: AiProviderId | null
    value: string | null
    onPick: (model: T) => void
    disabled?: boolean
    /**
     * `transcription`: dois grupos — modelos de transcrição (catálogo fixo) e, se o provedor ouve
     * áudio, os modelos comuns que recebem o arquivo; o item escolhido traz o `modo`.
     */
    kind?: AiModelKind
}

/** Seletor de modelo de um provedor de IA (busca + atualizar a lista). Usado pelos usos de IA e pelo JEV. */
export function ModelPicker(props: ModelPickerProps<AiModelDto> & { kind?: "text" }): React.JSX.Element
export function ModelPicker(props: ModelPickerProps<TranscriptionModelOption> & { kind: "transcription" }): React.JSX.Element
export function ModelPicker(props: ModelPickerProps<AiModelDto> | ModelPickerProps<TranscriptionModelOption>) {
    if (props.kind === "transcription") return <TranscriptionModelPicker {...(props as ModelPickerProps<TranscriptionModelOption>)} />
    return <TextModelPicker {...(props as ModelPickerProps<AiModelDto>)} />
}

function TextModelPicker({ id, provider, value, onPick, disabled = false }: ModelPickerProps<AiModelDto>) {
    const models = useAiModels(provider)
    return (
        <ModelSearch
            id={id}
            provider={provider}
            value={value}
            onPick={onPick}
            disabled={disabled}
            items={models.data ?? []}
            loading={models.isLoading}
            fetching={models.isFetching}
            emptyText={models.isError ? apiErrorMessage(models.error, "Não foi possível listar os modelos") : "Nenhum modelo disponível"}
            refreshable
        />
    )
}

function TranscriptionModelPicker({ id, provider, value, onPick, disabled = false }: ModelPickerProps<TranscriptionModelOption>) {
    const models = useTranscriptionModels(provider)
    return (
        <div className="space-y-1">
            <ModelSearch
                id={id}
                provider={provider}
                value={value}
                onPick={onPick}
                disabled={disabled}
                items={models.data}
                loading={models.isLoading && models.data.length === 0}
                fetching={models.isFetching}
                emptyText="Nenhum modelo disponível"
                groupOf={(item) => TRANSCRIPTION_MODE_GROUPS[item.modo]}
                refreshable={models.listens}
            />
            {models.providerError && <p className="text-xs text-muted-foreground">Não foi possível listar os modelos que ouvem áudio</p>}
        </div>
    )
}

interface ModelSearchProps<T extends AiModelDto> {
    id: string
    provider: AiProviderId | null
    value: string | null
    onPick: (model: T) => void
    disabled: boolean
    items: readonly T[]
    loading: boolean
    fetching: boolean
    emptyText: string
    groupOf?: (item: T) => string
    /** Mostra "Atualizar a lista de modelos" (lista do provedor). */
    refreshable: boolean
}

function ModelSearch<T extends AiModelDto>({ id, provider, value, onPick, disabled, items, loading, fetching, emptyText, groupOf, refreshable }: ModelSearchProps<T>) {
    const queryClient = useQueryClient()
    const current = items.find((item) => item.id === value)
    return (
        <div className="flex gap-2">
            <SearchPicker<T>
                trigger={
                    // O Button do DS envolve os filhos num span: ele ocupa a largura para o chevron ir ao fim.
                    <Button id={id} className="w-full min-w-0 font-normal [&>span]:w-full [&>span]:min-w-0" disabled={!provider || disabled}>
                        <span className="min-w-0 flex-1 truncate text-left">{current?.name ?? value ?? "Escolha o modelo"}</span>
                        <ChevronsUpDown className="size-4 shrink-0 text-icon-subtle" aria-hidden />
                    </Button>
                }
                items={items}
                getKey={(item) => item.id}
                searchKeys={["name", "id", "group"]}
                groupOf={groupOf}
                renderItem={(item) => (
                    <span className="min-w-0 flex-1">
                        <span className="block truncate font-medium">{item.name}</span>
                        <span className="block truncate font-mono text-[11px] text-muted-foreground">{item.group ? `${item.group} · ` : ""}{item.id}</span>
                    </span>
                )}
                onPick={onPick}
                loading={loading}
                disabled={!provider || disabled}
                matchTriggerWidth
                placeholder="Buscar modelo"
                searchLabel="Buscar modelo"
                listLabel="Modelos"
                emptyText={emptyText}
                emptySearchText="Nenhum modelo encontrado"
            />
            {refreshable && (
                // Botão só com ícone fora do IconButton: o ícone gira durante a busca sem bloquear o clique.
                <Button
                    appearance="subtle"
                    className="w-9 px-0"
                    aria-label="Atualizar a lista de modelos"
                    disabled={!provider}
                    onClick={() => provider && void queryClient.fetchQuery({ queryKey: aiKeys.models(provider), staleTime: 0 })}
                >
                    <RefreshCw className={fetching ? "size-4 animate-spin" : "size-4"} aria-hidden />
                </Button>
            )}
        </div>
    )
}
