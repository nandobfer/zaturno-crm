"use client";

import { useId } from "react";
import { cva } from "class-variance-authority";
import { Checkbox as CheckboxPrimitive } from "radix-ui";
import { Icon, type IconSize } from "@/components/zaturno/icons/icon";
import { cn } from "@/lib/zaturno/utils";
import { FieldError, HelperMessage, Label } from "./field";
import { Spinner } from "./spinner";

export type CheckboxSize = "md" | "lg";

/*
 * Caixa: 16px (md) ou 20px (lg), com área de toque de pelo menos 24px (pseudo-elemento em volta) além do rótulo.
 * Estados:
 * - hover: fundo neutro sutil (desmarcado) ou marca hover (marcado);
 * - foco: anel fino na cor de foco;
 * - erro: borda de erro (desmarcado);
 * - desabilitado: 50% de opacidade;
 * - carregando: indicador no lugar da marca, sem aceitar cliques.
 * Adaptação do CRM (ADR 0005, acabamento da #186): borda na cor da marca e desabilitado com 50% de opacidade.
 */
const boxVariants = cva(
  [
    "relative inline-flex shrink-0 items-center justify-center rounded-050 border border-brand bg-surface-raised text-inverse shadow-sm",
    "transition-colors duration-fast ease-standard",
    "after:absolute after:-inset-050 after:content-['']",
    "focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-focused",
    "not-disabled:not-aria-busy:hover:bg-neutral-subtle-hovered",
    "data-[state=checked]:bg-brand-bold data-[state=indeterminate]:bg-brand-bold",
    "not-disabled:not-aria-busy:data-[state=checked]:hover:bg-brand-bold-hovered not-disabled:not-aria-busy:data-[state=indeterminate]:hover:bg-brand-bold-hovered",
    "aria-invalid:data-[state=unchecked]:border-danger",
    "disabled:cursor-not-allowed disabled:opacity-50",
    "aria-busy:cursor-progress",
  ],
  {
    variants: {
      size: {
        md: "mt-025 size-icon-sm",
        lg: "size-icon-md",
      },
    },
    defaultVariants: { size: "md" },
  },
);

const iconSize: Record<CheckboxSize, IconSize> = { md: "sm", lg: "md" };

export type CheckboxProps = Omit<React.ComponentProps<typeof CheckboxPrimitive.Root>, "asChild"> & {
  /** Rótulo, obrigatório. Clicar no rótulo também marca. */
  label: React.ReactNode;
  /** Esconde o rótulo na tela (ex.: seleção de linha em tabela). Exige label em texto. */
  isLabelHidden?: boolean;
  /** Explicação abaixo do rótulo. */
  helperText?: React.ReactNode;
  error?: React.ReactNode;
  size?: CheckboxSize;
  /** Salvando a mudança: mostra o indicador e ignora novos cliques. */
  isLoading?: boolean;
  loadingLabel?: string;
};

export function Checkbox({
  label,
  isLabelHidden,
  helperText,
  error,
  size = "md",
  isLoading = false,
  loadingLabel = "Salvando",
  required,
  id,
  className,
  onClick,
  "aria-describedby": describedBy,
  ...props
}: CheckboxProps) {
  const autoId = useId();
  const boxId = id ?? autoId;
  const helperId = `${boxId}-helper`;
  const errorId = `${boxId}-error`;
  const invalid = Boolean(error);
  const glyph = iconSize[size];
  const describedByIds = [helperText && helperId, invalid && errorId, describedBy].filter(Boolean).join(" ");

  return (
    <div className={cn("flex flex-col gap-050", className)}>
      <div className="group/row flex items-start gap-100">
        <CheckboxPrimitive.Root
          id={boxId}
          required={required}
          aria-invalid={invalid || undefined}
          aria-describedby={describedByIds || undefined}
          aria-busy={isLoading || undefined}
          className={boxVariants({ size })}
          onClick={(event) => {
            // Durante o carregamento, o Radix não troca o estado (preventDefault cancela o handler interno).
            if (isLoading) event.preventDefault();
            onClick?.(event);
          }}
          {...props}
        >
          {isLoading ? (
            <Spinner size={glyph} label={loadingLabel} className="text-icon-subtle" />
          ) : (
            <CheckboxPrimitive.Indicator className="group/indicator inline-flex">
              <Icon name="check" size={glyph} strokeWidth={3} className="group-data-[state=indeterminate]/indicator:hidden" />
              <Icon name="minus" size={glyph} strokeWidth={3} className="hidden group-data-[state=indeterminate]/indicator:block" />
            </CheckboxPrimitive.Indicator>
          )}
        </CheckboxPrimitive.Root>

        <div className="flex min-w-0 flex-col gap-025">
          <Label
            htmlFor={boxId}
            isRequired={required}
            isHidden={isLabelHidden}
            className={cn(
              "cursor-pointer text-body text-default group-has-[:disabled]/row:cursor-not-allowed group-has-[:disabled]/row:opacity-50",
              size === "lg" && "text-body-large",
            )}
          >
            {label}
          </Label>
          {helperText && <HelperMessage id={helperId}>{helperText}</HelperMessage>}
        </div>
      </div>
      <FieldError id={errorId} error={error} />
    </div>
  );
}

export type CheckboxGroupProps = {
  /** Pergunta ou título do grupo (vira a legenda do fieldset). */
  label: string;
  helperText?: React.ReactNode;
  /** Erro do grupo inteiro, como "Selecione pelo menos uma filial.". */
  error?: React.ReactNode;
  isRequired?: boolean;
  className?: string;
  children: React.ReactNode;
};

/** Lista de checkboxes com rótulo, orientação e erro próprios. */
export function CheckboxGroup({ label, helperText, error, isRequired, className, children }: CheckboxGroupProps) {
  const id = useId();
  const helperId = `${id}-helper`;
  const errorId = `${id}-error`;
  const describedByIds = [helperText && helperId, error && errorId].filter(Boolean).join(" ");

  return (
    <fieldset
      aria-describedby={describedByIds || undefined}
      aria-invalid={error ? true : undefined}
      className={cn("flex min-w-0 flex-col gap-100", className)}
    >
      <legend className="mb-050 text-heading-xsmall text-default">
        {label}
        {isRequired && (
          <span aria-hidden="true" className="ml-025 text-danger">
            *
          </span>
        )}
      </legend>
      {helperText && (
        <HelperMessage id={helperId} className="-mt-100">
          {helperText}
        </HelperMessage>
      )}
      <div className="flex flex-col gap-100">{children}</div>
      <FieldError id={errorId} error={error} />
    </fieldset>
  );
}
