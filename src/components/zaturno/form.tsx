"use client";

import { useEffect, useId, useRef } from "react";
import { Icon } from "@/components/zaturno/icons/icon";
import { cn } from "@/lib/zaturno/utils";

export type FormError = {
  /** id do campo com erro: o link do resumo leva o foco até ele. */
  id: string;
  message: string;
};

export type FormProps = Omit<React.ComponentProps<"form">, "noValidate"> & {
  /**
   * Erros do último envio. Depois de um envio com erros, o resumo aparece no topo e recebe o foco,
   * e cada item leva ao campo. Os campos também mostram o próprio erro (prop error).
   */
  errors?: FormError[];
  /** Título do resumo. Por padrão, "Corrija 2 campos para continuar". */
  errorTitle?: string;
};

/**
 * Formulário com validação acessível: a validação do navegador fica desligada (noValidate) e os erros
 * aparecem em português, no campo e num resumo no topo.
 */
export function Form({ errors = [], errorTitle, onSubmit, className, children, ...props }: FormProps) {
  const id = useId();
  const summaryRef = useRef<HTMLDivElement>(null);
  const submitted = useRef(false);

  // O foco só vai ao resumo depois de um envio, não quando os erros mudam enquanto a pessoa corrige.
  useEffect(() => {
    if (submitted.current && errors.length > 0) summaryRef.current?.focus();
    submitted.current = false;
  }, [errors]);

  const title = errorTitle ?? `Corrija ${errors.length === 1 ? "1 campo" : `${errors.length} campos`} para continuar`;

  return (
    <form
      noValidate
      onSubmit={(event) => {
        submitted.current = true;
        onSubmit?.(event);
      }}
      className={cn("flex flex-col gap-300", className)}
      {...props}
    >
      {errors.length > 0 && (
        <div
          ref={summaryRef}
          tabIndex={-1}
          aria-labelledby={`${id}-summary`}
          className="flex gap-150 rounded-200 border border-danger bg-danger p-200 text-default"
        >
          <Icon name="circle-alert" className="text-icon-danger" />
          <div className="flex flex-col gap-075">
            <h2 id={`${id}-summary`} className="text-heading-xsmall">
              {title}
            </h2>
            <ul className="flex list-disc flex-col gap-025 pl-250 text-body">
              {errors.map((error) => (
                <li key={error.id}>
                  <a
                    href={`#${error.id}`}
                    className="text-link underline hover:text-link-pressed"
                    onClick={(event) => {
                      const field = document.getElementById(error.id);
                      if (!field) return;
                      event.preventDefault();
                      field.focus();
                      field.scrollIntoView({ block: "center" });
                    }}
                  >
                    {error.message}
                  </a>
                </li>
              ))}
            </ul>
          </div>
        </div>
      )}
      {children}
    </form>
  );
}

export type FormSectionProps = {
  title: string;
  description?: React.ReactNode;
  /** Campos lado a lado a partir de telas médias. No celular, sempre um embaixo do outro. */
  columns?: 1 | 2;
  children: React.ReactNode;
  className?: string;
};

/** Grupo de campos com título (fieldset + legend): o leitor de tela anuncia o título ao entrar no grupo. */
export function FormSection({ title, description, columns = 1, children, className }: FormSectionProps) {
  return (
    <fieldset className={cn("flex min-w-0 flex-col gap-200", className)}>
      <div className="flex flex-col gap-050">
        <legend className="text-heading-small text-default">{title}</legend>
        {description && <p className="text-body text-subtle">{description}</p>}
      </div>
      <div className={cn("grid gap-200", columns === 2 && "sm:grid-cols-2")}>{children}</div>
    </fieldset>
  );
}

export type FormActionsProps = {
  children: React.ReactNode;
  /** end: ação principal à direita (padrão em telas de cadastro); start: à esquerda (formulários curtos). */
  align?: "start" | "end";
  className?: string;
};

/** Botões do fim do formulário: a ação principal por último (end) e as secundárias antes. */
export function FormActions({ children, align = "end", className }: FormActionsProps) {
  return (
    <div
      className={cn(
        "flex flex-wrap items-center gap-100 border-t border-default pt-200",
        align === "end" ? "justify-end" : "justify-start",
        className,
      )}
    >
      {children}
    </div>
  );
}
