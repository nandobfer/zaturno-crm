"use client"

import { useState } from "react"
import { Braces } from "lucide-react"
import { mediaHeaderFormat, templateFields, type SourceCatalog, type TemplateField, type TemplateShape, type VariableSource } from "../utils/variables"
import { HeaderMediaField, type HeaderMedia, type HeaderMediaUploader, type UploadedHeaderMedia } from "./HeaderMediaField"
import { VariableSourceField } from "./VariableSourceField"

interface TemplateVariablesFormProps<T extends string> {
    template: TemplateShape
    catalog: SourceCatalog<T>
    variaveis: Record<string, VariableSource<T>> | undefined
    onVariableChange: (key: string, source: VariableSource<T>) => void
    /** Arquivo do cabeçalho de mídia (só aparece quando o template exige); sem ele, quem usa não aceita templates de mídia. */
    headerMedia?: {
        value: HeaderMedia | null
        onChange: (value: HeaderMedia, uploaded: UploadedHeaderMedia) => void
        upload: HeaderMediaUploader
        href?: (storageKey: string) => string
        hint: string
        "aria-label": string
    }
    /** Destinatário já conhecido: mostra o valor que cada origem vai gerar (ver `VariableSourceField`). */
    resolve?: (source: VariableSource<T>) => string | null
    /** Texto quando o template não tem variáveis nem arquivo. */
    noVariablesText: string
    disabled?: boolean
}

const GROUPS: Array<{ kind: TemplateField["kind"]; title: string }> = [
    { kind: "header", title: "Cabeçalho" },
    { kind: "body", title: "Mensagem" },
    { kind: "button", title: "Botões" },
]

/**
 * Mapa de variáveis do template (campanha e Nova conversa): origem de cada variável, agrupadas em
 * Cabeçalho, Mensagem e Botões (títulos só com mais de um grupo), e o arquivo do cabeçalho de
 * mídia. Um seletor de origem aberto por vez.
 */
export function TemplateVariablesForm<T extends string>({ template, catalog, variaveis, onVariableChange, headerMedia, resolve, noVariablesText, disabled }: TemplateVariablesFormProps<T>) {
    const fields = templateFields(template)
    const media = mediaHeaderFormat(template)
    const [openKey, setOpenKey] = useState<string | null>(null)
    const groups = GROUPS.map((group) => ({ ...group, fields: fields.filter((field) => field.kind === group.kind) })).filter((group) => group.fields.length > 0)
    const titled = groups.length > 1

    return (
        <div className="space-y-3">
            <h3 className="flex items-center gap-2 text-sm font-semibold">
                <Braces className="h-4 w-4 text-primary" aria-hidden /> Variáveis do template
            </h3>
            {media && headerMedia && (
                <HeaderMediaField
                    format={media}
                    value={headerMedia.value}
                    onChange={headerMedia.onChange}
                    upload={headerMedia.upload}
                    href={headerMedia.value && headerMedia.href ? headerMedia.href(headerMedia.value.storageKey) : null}
                    hint={headerMedia.hint}
                    aria-label={headerMedia["aria-label"]}
                    disabled={disabled}
                />
            )}
            {fields.length === 0
                ? !media && <p className="text-sm text-muted-foreground">{noVariablesText}</p>
                : groups.map((group) => (
                      <section key={group.kind} className="space-y-2" aria-label={group.title}>
                          {titled && <h4 className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">{group.title}</h4>}
                          {group.fields.map((field) => (
                              <VariableSourceField
                                  key={field.key}
                                  catalog={catalog}
                                  field={field}
                                  value={variaveis?.[field.key]}
                                  resolve={resolve}
                                  disabled={disabled}
                                  open={openKey === field.key}
                                  onOpenChange={(open) => setOpenKey(open ? field.key : null)}
                                  onChange={(source) => onVariableChange(field.key, source)}
                              />
                          ))}
                      </section>
                  ))}
        </div>
    )
}
