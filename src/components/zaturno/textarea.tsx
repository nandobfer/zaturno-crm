"use client";

import { useId, useState } from "react";
import { cn } from "@/lib/zaturno/utils";
import { FieldError, HelperMessage, Label } from "./field";
import { Spinner } from "./spinner";

export type TextAreaProps = Omit<React.ComponentProps<"textarea">, "children"> & {
  /** Rótulo, obrigatório. */
  label: string;
  isLabelHidden?: boolean;
  helperText?: React.ReactNode;
  error?: React.ReactNode;
  /** Mostra "N de M caracteres" quando há maxLength. */
  showCount?: boolean;
  /**
   * Asterisco de obrigatório só no visual, sem o `required` nativo (que liga a validação do navegador num form sem
   * noValidate). Adaptação do CRM, ADR 0005.
   */
  isRequired?: boolean;
  /** Processando o texto (sugestão, validação no servidor). O campo continua editável. */
  isLoading?: boolean;
  className?: string;
};

/**
 * Texto de várias linhas: observações, justificativas, descrições. Cresce na vertical se a pessoa arrastar.
 * Adaptação do CRM (ADR 0005, acabamento da #186): cantos de 6px, sombra leve e desabilitado com 50% de opacidade.
 */
export function TextArea({
  label,
  isLabelHidden,
  helperText,
  error,
  showCount,
  isLoading,
  required,
  isRequired,
  id,
  rows = 3,
  maxLength,
  value,
  defaultValue,
  onChange,
  className,
  "aria-describedby": describedBy,
  ...props
}: TextAreaProps) {
  const autoId = useId();
  const fieldId = id ?? autoId;
  const ids = { helper: `${fieldId}-helper`, error: `${fieldId}-error`, count: `${fieldId}-count` };
  const invalid = Boolean(error);
  // Contagem: acompanha o valor controlado ou, sem ele, o que foi digitado.
  const [typed, setTyped] = useState(String(defaultValue ?? "").length);
  const length = value !== undefined ? String(value).length : typed;
  const counting = showCount && maxLength !== undefined;

  const describedByIds = [helperText && ids.helper, invalid && ids.error, counting && ids.count, describedBy]
    .filter(Boolean)
    .join(" ");

  return (
    <div className={cn("flex flex-col gap-050", className)}>
      <Label htmlFor={fieldId} isRequired={required || isRequired} isHidden={isLabelHidden}>
        {label}
      </Label>
      <div
        data-invalid={invalid || undefined}
        className={cn(
          "relative flex rounded-md border border-input bg-surface-raised text-default shadow-sm",
          "transition-colors duration-fast ease-standard",
          "not-has-[textarea:disabled]:not-focus-within:hover:bg-neutral-subtle-hovered",
          "focus-within:border-focused focus-within:outline focus-within:outline-1 focus-within:outline-focused",
          "data-invalid:not-focus-within:border-danger",
          "has-[textarea[readonly]]:bg-neutral",
          "has-[textarea:disabled]:opacity-50",
        )}
      >
        <textarea
          id={fieldId}
          rows={rows}
          required={required}
          maxLength={maxLength}
          value={value}
          defaultValue={defaultValue}
          aria-invalid={invalid || undefined}
          aria-describedby={describedByIds || undefined}
          aria-busy={isLoading || undefined}
          onChange={(event) => {
            setTyped(event.target.value.length);
            onChange?.(event);
          }}
          className={cn(
            "min-h-600 w-full resize-y bg-transparent px-150 py-100 text-body-large outline-none sm:text-body",
            "placeholder:text-subtlest disabled:cursor-not-allowed",
            isLoading && "pr-400",
          )}
          {...props}
        />
        {isLoading && <Spinner size="sm" className="absolute top-100 right-100 text-icon-subtle" />}
      </div>
      <div className="flex items-start justify-between gap-200">
        <div className="flex min-w-0 flex-col gap-050">
          {helperText && <HelperMessage id={ids.helper}>{helperText}</HelperMessage>}
          <FieldError id={ids.error} error={error} />
        </div>
        {counting && (
          <p id={ids.count} className="shrink-0 text-body-small text-subtlest tabular-nums">
            {length} de {maxLength} caracteres
          </p>
        )}
      </div>
    </div>
  );
}
