"use client"

import { useState } from "react"
import { MapPin } from "lucide-react"
import { fieldBoxVariants } from "@/components/zaturno/text-field"
import { useFieldControl } from "@/components/crm/field"
import { parseCoordinates, type Coordinates } from "@/lib/geo/maps-link"

interface CoordinatesInputProps {
    id: string
    value: Coordinates | null
    onChange: (value: Coordinates | null) => void
    placeholder?: string
    "aria-invalid"?: boolean
}

const format = (value: Coordinates | null) => (value ? `${value.latitude}, ${value.longitude}` : "")

/**
 * Campo de coordenadas que aceita "lat, lng" ou um link do Google Maps colado. Texto que não é
 * coordenada fica no campo com aviso, e o valor vira `null`. Caixa de campo do DS (`fieldBoxVariants`);
 * dentro de um `Field`, herda `aria-invalid`/`aria-describedby` pelo `id`.
 */
export function CoordinatesInput({ id, value, onChange, placeholder, ...rest }: CoordinatesInputProps) {
    const [text, setText] = useState(() => format(value))
    const [lastValue, setLastValue] = useState(value)
    // Valor externo (reset do formulário, atalho de filial) sobrescreve o texto quando diverge.
    if (value?.latitude !== lastValue?.latitude || value?.longitude !== lastValue?.longitude) {
        setLastValue(value)
        const current = parseCoordinates(text)
        if (value?.latitude !== current?.latitude || value?.longitude !== current?.longitude) setText(format(value))
    }
    const parsed = parseCoordinates(text)
    const invalid = text.trim().length > 0 && !parsed
    const control = useFieldControl({ id, "aria-invalid": rest["aria-invalid"] || invalid })

    return (
        <div className="space-y-1">
            <div className={fieldBoxVariants({ size: "md" })} data-invalid={control["aria-invalid"] === true || undefined}>
                <MapPin className="size-icon-sm shrink-0 text-icon-subtle" aria-hidden />
                <input
                    {...control}
                    value={text}
                    placeholder={placeholder ?? "-25.4284, -49.2733 ou link do Google Maps"}
                    onChange={(event) => {
                        setText(event.target.value)
                        onChange(parseCoordinates(event.target.value))
                    }}
                    onBlur={() => parsed && setText(format(parsed))}
                    className="h-full min-w-0 flex-1 bg-transparent outline-none placeholder:text-subtlest"
                />
            </div>
            {invalid && <p className="text-xs text-danger">Não encontramos coordenadas. Cole “latitude, longitude” ou um link do Google Maps com o ponto (links encurtados não servem).</p>}
        </div>
    )
}
