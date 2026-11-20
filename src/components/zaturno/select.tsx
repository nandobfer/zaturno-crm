"use client";

import { useId, useState } from "react";
import { AnimatePresence, motion } from "framer-motion";
import { Select as SelectPrimitive } from "radix-ui";
import { Icon, type IconSize } from "@/components/zaturno/icons/icon";
import { cn } from "@/lib/zaturno/utils";
import { FieldError, fieldBoxSizes, HelperMessage, Label, type FieldSize } from "./field";
import { Spinner } from "./spinner";

export type SelectOption = { value: string; label: string; disabled?: boolean };
export type SelectGroup = { label: string; options: SelectOption[] };

export type SelectProps = {
  /** Rótulo, obrigatório. */
  label: string;
  isLabelHidden?: boolean;
  /** Opções, ou grupos de opções com título. */
  options: SelectOption[] | SelectGroup[];
  placeholder?: string;
  value?: string;
  defaultValue?: string;
  onValueChange?: (value: string) => void;
  helperText?: React.ReactNode;
  error?: React.ReactNode;
  size?: FieldSize;
  /** Opções ainda carregando: o campo não abre até terminar. */
  isLoading?: boolean;
  loadingLabel?: string;
  required?: boolean;
  /** Asterisco de obrigatório só no visual, sem o `required` nativo (adaptação do CRM, ADR 0005). */
  isRequired?: boolean;
  disabled?: boolean;
  /** Nome no envio do formulário. */
  name?: string;
  id?: string;
  className?: string;
};

const iconSize: Record<FieldSize, IconSize> = { sm: "sm", md: "sm", lg: "md" };

const isGrouped = (options: SelectProps["options"]): options is SelectGroup[] =>
  options.length > 0 && "options" in options[0]!;

function Option({ option }: { option: SelectOption }) {
  return (
    <SelectPrimitive.Item
      value={option.value}
      disabled={option.disabled}
      className={cn(
        "relative flex cursor-pointer items-center gap-100 rounded-100 py-075 pr-400 pl-100 text-body text-default outline-none select-none",
        "data-highlighted:bg-neutral-subtle-hovered data-[state=checked]:text-brand",
        "data-disabled:cursor-not-allowed data-disabled:text-disabled",
      )}
    >
      <SelectPrimitive.ItemText>{option.label}</SelectPrimitive.ItemText>
      <SelectPrimitive.ItemIndicator className="absolute right-100 inline-flex">
        <Icon name="check" size="sm" />
      </SelectPrimitive.ItemIndicator>
    </SelectPrimitive.Item>
  );
}

/**
 * Escolha de uma opção numa lista curta (até cerca de 15 itens). Para listas longas ou com busca, use a
 * seleção com busca (combobox). Teclado: setas, Enter, Esc e digitar para pular à opção.
 * Adaptações do CRM (ADR 0005): acabamento da #186 (36px, cantos de 6px, sombra leve, desabilitado com 50%)
 * e a lista abrindo com Framer Motion.
 */
export function Select({
  label,
  isLabelHidden,
  options,
  placeholder = "Selecione",
  value,
  defaultValue,
  onValueChange,
  helperText,
  error,
  size = "md",
  isLoading,
  loadingLabel = "Carregando opções",
  required,
  isRequired,
  disabled,
  name,
  id,
  className,
}: SelectProps) {
  const autoId = useId();
  const triggerId = id ?? autoId;
  const ids = { helper: `${triggerId}-helper`, error: `${triggerId}-error` };
  const invalid = Boolean(error);
  const glyph = iconSize[size];
  const describedByIds = [helperText && ids.helper, invalid && ids.error].filter(Boolean).join(" ");
  const [open, setOpen] = useState(false);
  // A lista só existe aberta (para o Framer Motion animar a saída), e o Radix tira dela o texto do valor escolhido:
  // o rótulo vai direto para o campo, senão ele fica vazio enquanto fechado.
  const [uncontrolled, setUncontrolled] = useState(defaultValue);
  const current = value ?? uncontrolled;
  const flat = isGrouped(options) ? options.flatMap((group) => group.options) : options;
  const selectedLabel = flat.find((option) => option.value === current)?.label;

  return (
    <div className={cn("flex flex-col gap-050", className)}>
      <Label htmlFor={triggerId} isRequired={required || isRequired} isHidden={isLabelHidden}>
        {label}
      </Label>

      <SelectPrimitive.Root
        value={value}
        defaultValue={defaultValue}
        onValueChange={(next) => {
          setUncontrolled(next);
          onValueChange?.(next);
        }}
        open={open}
        onOpenChange={setOpen}
        required={required}
        disabled={disabled || isLoading}
        name={name}
      >
        <SelectPrimitive.Trigger
          id={triggerId}
          aria-invalid={invalid || undefined}
          aria-describedby={describedByIds || undefined}
          aria-busy={isLoading || undefined}
          data-invalid={invalid || undefined}
          className={cn(
            "flex w-full items-center justify-between border border-input bg-surface-raised text-start text-default shadow-sm",
            "transition-colors duration-fast ease-standard",
            fieldBoxSizes[size],
            "not-disabled:hover:bg-neutral-subtle-hovered",
            // Foco igual ao do campo de texto: borda + 1px de contorno, sem afastamento.
            "focus-visible:border-focused focus-visible:outline-1 focus-visible:outline-offset-0 data-[state=open]:border-focused",
            "data-invalid:not-focus-visible:not-data-[state=open]:border-danger",
            "disabled:cursor-not-allowed disabled:opacity-50",
            "aria-busy:cursor-progress data-placeholder:text-subtlest",
          )}
        >
          <span className="min-w-0 flex-1 truncate">
            <SelectPrimitive.Value placeholder={isLoading ? loadingLabel : placeholder}>{selectedLabel}</SelectPrimitive.Value>
          </span>
          {isLoading ? (
            <Spinner size={glyph} label="" className="text-icon-subtle" />
          ) : (
            <SelectPrimitive.Icon asChild>
              <Icon name="chevron-down" size={glyph} className="text-icon-subtle" />
            </SelectPrimitive.Icon>
          )}
        </SelectPrimitive.Trigger>

        <AnimatePresence>
          {open && (
            <SelectPrimitive.Portal forceMount>
              <SelectPrimitive.Content position="popper" sideOffset={4} asChild>
                <motion.div
                  initial={{ opacity: 0, scale: 0.95 }}
                  animate={{ opacity: 1, scale: 1 }}
                  exit={{ opacity: 0, transition: { duration: 0.1 } }}
                  transition={{ duration: 0.15, ease: "easeOut" }}
                  className={cn(
                    "z-popover max-h-(--radix-select-content-available-height) min-w-(--radix-select-trigger-width) overflow-hidden",
                    "rounded-md border border-default bg-surface-overlay shadow-overlay",
                  )}
                >
                  <SelectPrimitive.Viewport className="p-050">
                    {isGrouped(options)
                      ? options.map((group, i) => (
                          <SelectPrimitive.Group key={group.label}>
                            {i > 0 && <SelectPrimitive.Separator className="my-050 h-px bg-neutral" />}
                            <SelectPrimitive.Label className="px-100 pt-100 pb-050 eyebrow text-subtlest">{group.label}</SelectPrimitive.Label>
                            {group.options.map((option) => (
                              <Option key={option.value} option={option} />
                            ))}
                          </SelectPrimitive.Group>
                        ))
                      : options.map((option) => <Option key={option.value} option={option} />)}
                  </SelectPrimitive.Viewport>
                </motion.div>
              </SelectPrimitive.Content>
            </SelectPrimitive.Portal>
          )}
        </AnimatePresence>
      </SelectPrimitive.Root>

      {helperText && <HelperMessage id={ids.helper}>{helperText}</HelperMessage>}
      <FieldError id={ids.error} error={error} />
      {isLoading && (
        <p role="status" className="sr-only">
          {loadingLabel}
        </p>
      )}
    </div>
  );
}
