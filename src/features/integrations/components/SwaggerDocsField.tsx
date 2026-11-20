"use client"

import { Compass } from "lucide-react"
import { Button } from "@/components/zaturno/button"
import { HelperMessage } from "@/components/zaturno/field"
import { TextField } from "@/components/zaturno/text-field"
import { Tooltip } from "@/components/zaturno/tooltip"
import { SWAGGER_URL_DESCRIPTION } from "@/lib/integrations/catalog"

interface SwaggerDocsFieldProps {
    value: string
    onChange: (value: string) => void
    savedUrl: string | null
    /** Há alterações não salvas no formulário. */
    dirty: boolean
    canExplore: boolean
    disabled?: boolean
    /** Documentação servida pelo próprio CRM: URL automática, somente leitura. */
    managed?: boolean
    onExplore: () => void
}

export const MANAGED_SWAGGER_DESCRIPTION =
    "Gerada e servida pelo próprio CRM a partir do código; não pode ser alterada. Entregue a terceiros a página /api/docs."

/** Motivo de o botão Explorar estar desabilitado, ou `null` quando pode explorar. */
export function exploreBlockedReason({
    savedUrl,
    dirty,
    canExplore,
}: Pick<SwaggerDocsFieldProps, "savedUrl" | "dirty" | "canExplore">): string | null {
    if (!canExplore) return "Sem permissão para explorar a API desta integração"
    if (!savedUrl) return "Cadastre e salve a URL da documentação para explorar"
    if (dirty) return "Salve ou desfaça as alterações para explorar"
    return null
}

/** Campo "Documentação Swagger (OpenAPI)" com o botão Explorar. */
export function SwaggerDocsField({ value, onChange, savedUrl, dirty, canExplore, disabled, managed, onExplore }: SwaggerDocsFieldProps) {
    const blocked = exploreBlockedReason({ savedUrl, dirty, canExplore })
    const button = (
        <Button type="button" onClick={onExplore} disabled={blocked !== null} className="shrink-0">
            <Compass className="size-4" aria-hidden /> Explorar
        </Button>
    )
    return (
        <div className="flex flex-col gap-050">
            <div className="flex items-end gap-2">
                <TextField
                    id="field-swagger-url"
                    // Gerenciada pelo CRM: o rótulo avisa (antes era um cadeado com aria-label).
                    label={managed ? "Documentação Swagger (OpenAPI) — gerenciada pelo CRM" : "Documentação Swagger (OpenAPI)"}
                    className="flex-1"
                    inputClassName="font-mono text-xs"
                    value={value}
                    onChange={(event) => onChange(event.target.value)}
                    placeholder="https://servico.exemplo.com/openapi.json"
                    disabled={disabled}
                    readOnly={managed}
                    aria-describedby="field-swagger-url-hint"
                />
                {blocked ? (
                    <Tooltip content={blocked}>
                        {/* span: botão desabilitado não dispara eventos de ponteiro. */}
                        <span tabIndex={0} className="inline-flex">
                            {button}
                        </span>
                    </Tooltip>
                ) : (
                    button
                )}
            </div>
            <HelperMessage id="field-swagger-url-hint">{managed ? MANAGED_SWAGGER_DESCRIPTION : SWAGGER_URL_DESCRIPTION}</HelperMessage>
        </div>
    )
}
