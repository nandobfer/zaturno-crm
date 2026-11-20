"use client";

import { useId } from "react";
import { RadioGroup as RadioPrimitive } from "radix-ui";
import { cn } from "@/lib/zaturno/utils";
import { ErrorMessage, HelperMessage } from "./field";

export type RadioOption = { value: string; label: string; description?: string; disabled?: boolean };

export type RadioGroupProps = {
  /** Pergunta do grupo, obrigatória: vira a legenda. */
  label: string;
  options: RadioOption[];
  value?: string;
  defaultValue?: string;
  onValueChange?: (value: string) => void;
  orientation?: "vertical" | "horizontal";
  size?: "md" | "lg";
  helperText?: React.ReactNode;
  error?: React.ReactNode;
  required?: boolean;
  disabled?: boolean;
  /** Nome no envio do formulário. */
  name?: string;
  className?: string;
};

/**
 * Uma opção entre poucas (2 a 5), todas visíveis. Teclado: Tab entra no grupo (na opção marcada),
 * setas mudam a opção.
 */
export function RadioGroup({
  label,
  options,
  value,
  defaultValue,
  onValueChange,
  orientation = "vertical",
  size = "md",
  helperText,
  error,
  required,
  disabled,
  name,
  className,
}: RadioGroupProps) {
  const id = useId();
  const ids = { label: `${id}-label`, helper: `${id}-helper`, error: `${id}-error` };
  const describedBy = [helperText && ids.helper, error && ids.error].filter(Boolean).join(" ") || undefined;

  return (
    <div className={cn("flex min-w-0 flex-col gap-100", className)}>
      <span id={ids.label} className="text-heading-xsmall text-default">
        {label}
        {required && (
          <span aria-hidden="true" className="ml-025 text-danger">
            *
          </span>
        )}
      </span>
      {helperText && (
        <HelperMessage id={ids.helper} className="-mt-050">
          {helperText}
        </HelperMessage>
      )}
      <RadioPrimitive.Root
        aria-labelledby={ids.label}
        aria-describedby={describedBy}
        aria-invalid={error ? true : undefined}
        aria-required={required || undefined}
        value={value}
        defaultValue={defaultValue}
        onValueChange={onValueChange}
        orientation={orientation}
        disabled={disabled}
        required={required}
        name={name}
        className={cn("flex gap-100", orientation === "vertical" ? "flex-col" : "flex-row flex-wrap gap-x-300")}
      >
        {options.map((option) => {
          const optionId = `${id}-${option.value}`;
          return (
            <div key={option.value} className="group/row flex items-start gap-100">
              <RadioPrimitive.Item
                id={optionId}
                value={option.value}
                disabled={option.disabled}
                aria-invalid={error ? true : undefined}
                className={cn(
                  "relative inline-flex shrink-0 items-center justify-center rounded-circle border border-input bg-surface-raised",
                  "transition-colors duration-fast ease-standard",
                  "after:absolute after:-inset-050 after:content-['']",
                  size === "md" ? "mt-025 size-icon-sm" : "size-icon-md",
                  "not-disabled:hover:bg-neutral-subtle-hovered",
                  "data-[state=checked]:border-brand data-[state=checked]:bg-brand-bold not-disabled:data-[state=checked]:hover:bg-brand-bold-hovered",
                  "aria-invalid:data-[state=unchecked]:border-danger",
                  "disabled:cursor-not-allowed disabled:border-default disabled:bg-disabled disabled:data-[state=checked]:bg-disabled",
                )}
              >
                <RadioPrimitive.Indicator
                  className={cn("block rounded-circle bg-surface-raised in-disabled:bg-neutral-bold", size === "md" ? "size-075" : "size-100")}
                />
              </RadioPrimitive.Item>
              <label
                htmlFor={optionId}
                className={cn(
                  "flex min-w-0 cursor-pointer flex-col text-default group-has-[:disabled]/row:cursor-not-allowed group-has-[:disabled]/row:text-disabled",
                  size === "md" ? "text-body" : "text-body-large",
                )}
              >
                {option.label}
                {option.description && <span className="text-body-small text-subtlest">{option.description}</span>}
              </label>
            </div>
          );
        })}
      </RadioPrimitive.Root>
      {error && <ErrorMessage id={ids.error}>{error}</ErrorMessage>}
    </div>
  );
}
