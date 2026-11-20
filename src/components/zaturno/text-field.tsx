"use client";

import { useId } from "react";
import { cva } from "class-variance-authority";
import { Icon, type IconSize } from "@/components/zaturno/icons/icon";
import type { IconName } from "@/components/zaturno/icons/registry";
import { cn } from "@/lib/zaturno/utils";
import { FieldError, fieldBoxSizes, HelperMessage, Label, type FieldSize } from "./field";
import { Spinner } from "./spinner";

export type TextFieldSize = FieldSize;

/*
 * O contorno fica na caixa em volta do input, para que ícone, prefixo e sufixo fiquem dentro dela.
 * Estados, todos pela caixa:
 * - hover: fundo neutro sutil (fora de foco, habilitado);
 * - foco: borda e contorno de 1px na cor de foco, com mouse ou teclado;
 * - erro: borda de erro quando fora de foco (em foco, vale o foco);
 * - desabilitado: 50% de opacidade (acabamento da #186); somente leitura: fundo neutro.
 */
export const fieldBoxVariants = cva(
  [
    "flex w-full items-center border border-input bg-surface-raised text-default shadow-sm",
    "transition-colors duration-fast ease-standard",
    "not-has-[input:disabled]:not-focus-within:hover:bg-neutral-subtle-hovered",
    "focus-within:border-focused focus-within:outline focus-within:outline-1 focus-within:outline-focused",
    "data-invalid:not-focus-within:border-danger",
    "has-[input[readonly]]:bg-neutral",
    "has-[input:disabled]:cursor-not-allowed has-[input:disabled]:opacity-50",
  ],
  {
    variants: { size: fieldBoxSizes },
    defaultVariants: { size: "md" },
  },
);

const iconSize: Record<TextFieldSize, IconSize> = { sm: "sm", md: "sm", lg: "md" };

export type TextFieldProps = Omit<React.ComponentProps<"input">, "size" | "prefix"> & {
  /** Rótulo, obrigatório: todo campo tem nome acessível. Use isLabelHidden quando o contexto já deixa claro. */
  label: string;
  isLabelHidden?: boolean;
  /** Orientação de preenchimento, exibida abaixo do campo. */
  helperText?: React.ReactNode;
  /** Mensagem de erro. Quando existe, o campo fica inválido (aria-invalid). */
  error?: React.ReactNode;
  size?: TextFieldSize;
  iconBefore?: IconName;
  /** Texto fixo antes do valor, como "R$". */
  prefix?: string;
  /** Texto fixo depois do valor, como "sc" ou "kg". */
  suffix?: string;
  /**
   * Asterisco de obrigatório só no visual, sem o `required` nativo (que liga a validação do navegador num form sem
   * noValidate). Adaptação do CRM, ADR 0005.
   */
  isRequired?: boolean;
  /** Carregamento ligado ao campo (busca, validação no servidor). O campo continua editável. */
  isLoading?: boolean;
  /** Conteúdo no fim da caixa, depois do valor (ex.: botão de mostrar a senha). Adaptação do CRM, ADR 0005. */
  elemAfterInput?: React.ReactNode;
  className?: string;
  /** Classes do input em si (alinhamento de números, por exemplo). */
  inputClassName?: string;
};

export function TextField({
  label,
  isLabelHidden,
  helperText,
  error,
  size = "md",
  iconBefore,
  prefix,
  suffix,
  isLoading,
  elemAfterInput,
  required,
  isRequired,
  id,
  className,
  inputClassName,
  "aria-describedby": describedBy,
  ...props
}: TextFieldProps) {
  const autoId = useId();
  const inputId = id ?? autoId;
  const ids = {
    prefix: `${inputId}-prefix`,
    suffix: `${inputId}-suffix`,
    helper: `${inputId}-helper`,
    error: `${inputId}-error`,
  };
  const invalid = Boolean(error);
  const glyph = iconSize[size];

  const describedByIds = [
    prefix && ids.prefix,
    suffix && ids.suffix,
    helperText && ids.helper,
    invalid && ids.error,
    describedBy,
  ]
    .filter(Boolean)
    .join(" ");

  return (
    <div className={cn("flex flex-col gap-050", className)}>
      <Label htmlFor={inputId} isRequired={required || isRequired} isHidden={isLabelHidden}>
        {label}
      </Label>

      <div className={fieldBoxVariants({ size })} data-invalid={invalid || undefined}>
        {iconBefore && <Icon name={iconBefore} size={glyph} className="text-icon-subtle" />}
        {prefix && (
          <span id={ids.prefix} className="shrink-0 text-subtlest">
            {prefix}
          </span>
        )}
        <input
          id={inputId}
          required={required}
          aria-invalid={invalid || undefined}
          aria-describedby={describedByIds || undefined}
          aria-busy={isLoading || undefined}
          className={cn(
            "h-full min-w-0 flex-1 bg-transparent outline-none placeholder:text-subtlest disabled:cursor-not-allowed",
            inputClassName,
          )}
          {...props}
        />
        {suffix && (
          <span id={ids.suffix} className="shrink-0 text-subtlest">
            {suffix}
          </span>
        )}
        {isLoading && <Spinner size={glyph} className="text-icon-subtle" />}
        {elemAfterInput}
      </div>

      {helperText && <HelperMessage id={ids.helper}>{helperText}</HelperMessage>}
      <FieldError id={ids.error} error={error} />
    </div>
  );
}
