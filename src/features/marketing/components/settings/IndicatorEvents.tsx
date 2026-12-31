"use client"
import { useForm } from "react-hook-form"
import { zodResolver } from "@hookform/resolvers/zod"
import { toast } from "sonner"
import { Card } from "@/components/zaturno/card"
import { Button } from "@/components/zaturno/button"
import { apiErrorMessage } from "@/lib/api"
import { useMarketingSettings, useSaveMarketingSettings } from "../../hooks/useMarketing"
import { indicatorsSchema } from "../../schemas"
import type { ConversionEventDto } from "../../conversions/types"
import type { MarketingSettingsDto } from "../../types"

export function IndicatorEvents({ events }: { events: ConversionEventDto[] }) {
    const { data, isError, refetch } = useMarketingSettings()
    if (isError)
        return (
            <Card title="Não foi possível consultar os indicadores">
                <Button onClick={() => void refetch()}>Tentar novamente</Button>
            </Card>
        )
    return data ? <Selection key={data.versao} events={events} data={data} /> : null
}
function Selection({ events, data }: { events: ConversionEventDto[]; data: MarketingSettingsDto }) {
    const save = useSaveMarketingSettings()
    const { register, handleSubmit, formState } = useForm({
        resolver: zodResolver(indicatorsSchema),
        defaultValues: data.indicadores ?? { qualificados: [], demonstracoes: [] },
        mode: "onChange",
    })
    return (
        <Card title="Indicadores do painel" description="Cada oportunidade conta uma vez por indicador.">
            <form
                noValidate
                className="space-y-3"
                onSubmit={handleSubmit((indicadores) =>
                    save.mutate(
                        { indicadores, versao: data.versao },
                        {
                            onSuccess: () => toast.success("Indicadores salvos"),
                            onError: (e) => toast.error(apiErrorMessage(e, "Confira os eventos e tente novamente.")),
                        },
                    ),
                )}
            >
                {(["qualificados", "demonstracoes"] as const).map((key) => {
                    const options = events.filter(
                        (e) => e.situacao === "ativo" && e.referenciaNome && e.acontecimento === (key === "qualificados" ? "entrada_coluna" : "compromisso"),
                    )
                    return (
                        <label className="block text-sm" key={key}>
                            {key === "qualificados" ? "Qualificados" : "Demonstrações agendadas"}
                            {data.indicadores?.[key].some((id) => !options.some((e) => e.id === id)) && (
                                <span role="alert"> · Revise os eventos indisponíveis.</span>
                            )}
                            <select multiple className="block w-full rounded border bg-background p-2" {...register(key)}>
                                {options.map((e) => (
                                    <option key={e.id} value={e.id}>
                                        {e.nome} · {e.referenciaNome}
                                    </option>
                                ))}
                            </select>
                        </label>
                    )
                })}
                <Button type="submit" isLoading={save.isPending} disabled={!formState.isDirty}>
                    Salvar indicadores
                </Button>
            </form>
        </Card>
    )
}
