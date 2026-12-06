"use client"

import Link from "next/link"
import { AnimatePresence, motion } from "framer-motion"
import { Search } from "lucide-react"
import { Card } from "@/components/zaturno/card"
import { FieldError, Label } from "@/components/zaturno/field"
import { OptionTabs } from "@/components/crm/option-tabs"
import { integrationPath, type IntegrationId } from "@/lib/integrations/catalog"
import { SEARCH_ENGINES, searchEngineDef, type SearchEngineId } from "@/lib/web-search/registry"
import { FallbackList } from "../FallbackList"

export const SEARCH_ENGINE_FALLBACK_HINT =
    "Usados quando o motor anterior está indisponível ou falha: não configurado, erro, limite de uso ou, no Nativo, modelo sem busca própria. A lista é tentada em ordem."

export const NATIVE_ENGINE_HINT = "Nativo: a busca é a do próprio modelo de cada tentativa. Quando o modelo não busca, a vez passa ao próximo motor; sem nenhum, a execução termina sem resultado."

export interface SearchEngineValue {
    motorBusca: SearchEngineId
    /** Item `null` = recém-adicionado, ainda sem escolha (o schema pede a escolha). */
    motoresReserva: readonly (SearchEngineId | null)[]
}

interface SearchEngineCardProps {
    value: SearchEngineValue
    onChange: (patch: Partial<SearchEngineValue>) => void
    /** A integração do motor está configurada (lida da central). */
    isConfigured: (integrationId: string) => boolean
    loading?: boolean
    errors?: { motorBusca?: string; motoresReserva?: readonly (string | undefined)[] }
    readOnly?: boolean
}

/** Opções do seletor de motor: os que dependem de integração sem chave ficam travados com o motivo, como os provedores. */
export function searchEngineOptions(isConfigured: (integrationId: string) => boolean, readOnly: boolean) {
    return SEARCH_ENGINES.map((engine) => {
        const reason = engine.integrationId && !isConfigured(engine.integrationId) ? "não configurado" : null
        return { value: engine.id as string, label: engine.label, disabled: Boolean(reason) || readOnly, title: reason ? `${engine.label}: ${reason}` : undefined }
    })
}

/**
 * Card "Motor de busca" do Agente Garimpeiro (ZC-85): o principal escolhido em abas, como o provedor de IA, e a lista
 * ordenada de motores de reserva (a mesma `FallbackList` dos provedores). O aviso aponta cada motor da lista que precisa
 * de configuração em Integrações.
 */
export function SearchEngineCard({ value, onChange, isConfigured, loading = false, errors = {}, readOnly = false }: SearchEngineCardProps) {
    const options = searchEngineOptions(isConfigured, readOnly)
    const list = [value.motorBusca, ...value.motoresReserva].filter((id): id is SearchEngineId => Boolean(id))
    const unique = [...new Set(list)]
    const missing = unique.map(searchEngineDef).filter((engine) => engine.integrationId && !isConfigured(engine.integrationId))
    const hasNative = list.includes("nativo")

    return (
        <Card icon={<Search />} title="Motor de busca" description="Onde o agente procura e lê as empresas na web.">
            <div className="space-y-4">
                <div className="flex flex-col gap-050">
                    <Label id="garimpeiro-motor-label">Motor de busca</Label>
                    <OptionTabs<string>
                        value={value.motorBusca}
                        onChange={(next) => {
                            if (next !== value.motorBusca) onChange({ motorBusca: next as SearchEngineId })
                        }}
                        options={options}
                        aria-labelledby="garimpeiro-motor-label"
                    />
                    <FieldError id="garimpeiro-motor-error" error={errors.motorBusca} />
                </div>
                <AnimatePresence initial={false}>
                    {hasNative && (
                        <motion.p key="nativo" initial={{ opacity: 0, height: 0 }} animate={{ opacity: 1, height: "auto" }} exit={{ opacity: 0, height: 0 }} transition={{ duration: 0.2 }} className="overflow-hidden text-xs text-muted-foreground">
                            {NATIVE_ENGINE_HINT}
                        </motion.p>
                    )}
                </AnimatePresence>
                <FallbackList<SearchEngineId | null>
                    idPrefix="garimpeiro-motor-fallback"
                    value={value.motoresReserva}
                    onChange={(motoresReserva) => onChange({ motoresReserva })}
                    emptyItem={() => null}
                    title="Motores de reserva (fallback)"
                    hint={SEARCH_ENGINE_FALLBACK_HINT}
                    listLabel="Motores de reserva"
                    emptyText="Sem reserva: se o motor principal falhar, a busca fica indisponível e a execução termina sem resultado."
                    readOnly={readOnly}
                    renderItem={(item, index, label, replace) => (
                        <div className="flex flex-col gap-050">
                            <Label id={`garimpeiro-motor-fallback-${index + 1}-label`}>{`Motor do ${label}`}</Label>
                            <OptionTabs<string> value={item ?? ""} onChange={(next) => replace(next as SearchEngineId)} options={options} aria-labelledby={`garimpeiro-motor-fallback-${index + 1}-label`} />
                            <FieldError id={`garimpeiro-motor-fallback-${index + 1}-error`} error={errors.motoresReserva?.[index]} />
                        </div>
                    )}
                />
                <AnimatePresence initial={false}>
                    {!loading && missing.length > 0 && (
                        <motion.div key="faltando" initial={{ opacity: 0, height: 0 }} animate={{ opacity: 1, height: "auto" }} exit={{ opacity: 0, height: 0 }} transition={{ duration: 0.2 }} className="overflow-hidden" role="status">
                            {missing.map((engine) => (
                                <p key={engine.id} className="text-xs text-warning">
                                    O {engine.label} não está configurado em Integrações{missing.length === unique.length ? " e nenhum motor da lista pode funcionar" : ""}.{" "}
                                    <Link href={integrationPath(engine.integrationId as IntegrationId)} className="font-medium underline-offset-4 hover:underline">
                                        Configurar o {engine.label}
                                    </Link>
                                </p>
                            ))}
                        </motion.div>
                    )}
                </AnimatePresence>
            </div>
        </Card>
    )
}
