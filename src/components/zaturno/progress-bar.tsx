"use client";

import { useId } from "react";
import { Progress } from "radix-ui";
import { cn } from "@/lib/zaturno/utils";
import { ErrorMessage, HelperMessage } from "./field";

export type ProgressBarAppearance = "default" | "success" | "warning" | "danger";
export type ProgressBarSize = "sm" | "md";

const barColor: Record<ProgressBarAppearance, string> = {
  default: "bg-brand-bold",
  success: "bg-success-bold",
  warning: "bg-warning-bold",
  danger: "bg-danger-bold",
};

const trackSize: Record<ProgressBarSize, string> = {
  sm: "h-050", // 4px: dentro de cards e linhas de lista
  md: "h-100", // 8px: padrão
};

export type ProgressBarProps = {
  /** Rótulo, obrigatório: diz o que está progredindo. */
  label: string;
  isLabelHidden?: boolean;
  /** Valor atual. Sem valor (undefined ou null), a barra fica indeterminada: sabe-se que anda, não quanto falta. */
  value?: number | null;
  max?: number;
  /** Texto do valor no lugar da porcentagem, como "3 de 10 arquivos". Também é o que o leitor de tela ouve. */
  valueText?: string;
  appearance?: ProgressBarAppearance;
  size?: ProgressBarSize;
  helperText?: React.ReactNode;
  /** Falha no processo: a barra fica vermelha e a mensagem aparece abaixo. */
  error?: React.ReactNode;
  className?: string;
};

/** Mostra quanto de uma tarefa já foi feito: envio de arquivo, importação, etapas de um cadastro. */
export function ProgressBar({
  label,
  isLabelHidden,
  value,
  max = 100,
  valueText,
  appearance = "default",
  size = "md",
  helperText,
  error,
  className,
}: ProgressBarProps) {
  const id = useId();
  const isIndeterminate = value === undefined || value === null;
  const clamped = isIndeterminate ? 0 : Math.min(Math.max(value, 0), max);
  const percent = Math.round((clamped / max) * 100);
  const text = valueText ?? (isIndeterminate ? undefined : `${percent}%`);
  const invalid = Boolean(error);
  const describedBy = [helperText && `${id}-helper`, invalid && `${id}-error`].filter(Boolean).join(" ");

  return (
    <div className={cn("flex flex-col gap-075", className)}>
      <div className={cn("flex items-baseline justify-between gap-150", isLabelHidden && "sr-only")}>
        <span id={`${id}-label`} className="text-heading-xsmall text-default">
          {label}
        </span>
        {text && (
          <span aria-hidden="true" className="text-body-small text-subtle tabular-nums">
            {text}
          </span>
        )}
      </div>
      <Progress.Root
        value={isIndeterminate ? null : clamped}
        max={max}
        getValueLabel={() => text ?? ""}
        aria-labelledby={`${id}-label`}
        aria-describedby={describedBy || undefined}
        aria-invalid={invalid || undefined}
        className={cn("relative w-full overflow-hidden rounded-circle bg-[var(--sp-border-bold)]", trackSize[size])}
      >
        <Progress.Indicator
          className={cn(
            "h-full rounded-circle",
            barColor[invalid ? "danger" : appearance],
            isIndeterminate
              ? "w-1/3 animate-progress-indeterminate motion-reduce:w-full motion-reduce:animate-none motion-reduce:opacity-50"
              : "transition-[width] duration-medium ease-standard motion-reduce:transition-none",
          )}
          style={isIndeterminate ? undefined : { width: `${percent}%` }}
        />
      </Progress.Root>
      {helperText && <HelperMessage id={`${id}-helper`}>{helperText}</HelperMessage>}
      {invalid && <ErrorMessage id={`${id}-error`}>{error}</ErrorMessage>}
    </div>
  );
}
