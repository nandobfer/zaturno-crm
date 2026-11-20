"use client";

import { useId } from "react";
import { Switch as SwitchPrimitive } from "radix-ui";
import { cn } from "@/lib/zaturno/utils";
import { FieldError, HelperMessage } from "./field";
import { Spinner } from "./spinner";

export type SwitchProps = Omit<React.ComponentProps<typeof SwitchPrimitive.Root>, "asChild" | "children"> & {
  /** Rótulo, obrigatório: diz o que fica ligado. */
  label: string;
  isLabelHidden?: boolean;
  helperText?: React.ReactNode;
  error?: React.ReactNode;
  size?: "md" | "lg";
  /** Salvando a mudança: mostra o indicador no botão e ignora novos cliques. */
  isLoading?: boolean;
  loadingLabel?: string;
};

/**
 * Liga ou desliga uma configuração que vale na hora, sem botão de salvar. Teclado: Espaço ou Enter alternam.
 * Para uma escolha que só vale ao enviar um formulário, use Checkbox.
 * Adaptação do CRM (ADR 0005, acabamento da #186): 44×24px no md, trilho claro e desabilitado com 50%.
 */
export function Switch({
  label,
  isLabelHidden,
  helperText,
  error,
  size = "md",
  isLoading = false,
  loadingLabel = "Salvando",
  id,
  className,
  onClick,
  "aria-describedby": describedByProp,
  ...props
}: SwitchProps) {
  const autoId = useId();
  const switchId = id ?? autoId;
  const ids = { label: `${switchId}-label`, helper: `${switchId}-helper`, error: `${switchId}-error` };
  const describedBy = [helperText && ids.helper, error && ids.error, describedByProp].filter(Boolean).join(" ") || undefined;
  const md = size === "md";

  return (
    <div className={cn("flex flex-col gap-050", className)}>
      <div className="group/row flex items-start gap-150">
        <SwitchPrimitive.Root
          id={switchId}
          // O rótulo dá o nome também por aria-labelledby (adaptação do CRM, ADR 0005): nem todo leitor de tela e ambiente
          // de teste liga um <label for> a um <button role="switch">; assim a tela não precisa repetir o nome em aria-label.
          // Um aria-label próprio da tela (ex.: "Desativar público X") continua valendo.
          aria-labelledby={props["aria-label"] ? undefined : ids.label}
          aria-describedby={describedBy}
          aria-invalid={error ? true : undefined}
          aria-busy={isLoading || undefined}
          onClick={(event) => {
            // Durante o salvamento, o estado não muda (preventDefault cancela o handler interno do Radix).
            if (isLoading) event.preventDefault();
            onClick?.(event);
          }}
          className={cn(
            "group/switch relative inline-flex shrink-0 items-center rounded-circle p-025",
            "transition-colors duration-fast ease-standard",
            "focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-focused",
            md ? "h-6 w-11" : "h-7 w-[3.25rem]",
            "bg-neutral-hovered data-[state=checked]:bg-brand-bold",
            "not-disabled:not-aria-busy:data-[state=checked]:hover:bg-brand-bold-hovered",
            // Área de toque de pelo menos 24px de altura, além do rótulo.
            "after:absolute after:-inset-050 after:content-['']",
            "disabled:cursor-not-allowed disabled:opacity-50 aria-busy:cursor-progress",
          )}
          {...props}
        >
          <SwitchPrimitive.Thumb
            className={cn(
              "flex items-center justify-center rounded-circle bg-surface-raised text-icon-subtle shadow-raised",
              "transition-transform duration-fast ease-standard",
              md ? "size-5 data-[state=checked]:translate-x-5" : "size-6 data-[state=checked]:translate-x-6",
            )}
          >
            {isLoading && <Spinner size="sm" label={loadingLabel} className="scale-75" />}
          </SwitchPrimitive.Thumb>
        </SwitchPrimitive.Root>
        <div className="flex min-w-0 flex-col gap-025">
          <label
            id={ids.label}
            htmlFor={switchId}
            className={cn(
              "cursor-pointer text-default group-has-[:disabled]/row:cursor-not-allowed group-has-[:disabled]/row:opacity-50",
              md ? "text-body" : "text-body-large",
              isLabelHidden && "sr-only",
            )}
          >
            {label}
          </label>
          {helperText && <HelperMessage id={ids.helper}>{helperText}</HelperMessage>}
        </div>
      </div>
      <FieldError id={ids.error} error={error} />
    </div>
  );
}
