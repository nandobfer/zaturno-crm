"use client";

import { AnimatePresence, motion } from "framer-motion";
import { Icon } from "@/components/zaturno/icons/icon";
import { cn } from "@/lib/zaturno/utils";

export type FieldSize = "sm" | "md" | "lg";

/**
 * Altura, espaçamento e texto da caixa de campo, iguais aos do botão para alinhar numa mesma linha.
 * Abaixo de sm, o texto de md e lg vai a 16px: menos que isso faz o iOS dar zoom ao focar.
 * Adaptação do CRM (ADR 0005, acabamento da #186): 36px no md, cantos de 6px e sombra leve.
 */
export const fieldBoxSizes: Record<FieldSize, string> = {
  sm: "h-8 gap-050 rounded-md px-100 text-body-small",
  md: "h-9 gap-075 rounded-md px-150 text-body-large sm:text-body",
  lg: "h-10 gap-100 rounded-md px-150 text-body-large sm:text-body",
};

/*
 * Peças comuns a todos os campos de formulário (campo de texto, seleção, checkbox...).
 * Os componentes de campo já montam estas peças e ligam os ids; use-as direto só em campos próprios.
 */

export type LabelProps = React.ComponentProps<"label"> & {
  /** Mostra o asterisco. O campo em si também precisa de required, que é o que o leitor de tela anuncia. */
  isRequired?: boolean;
  /** Esconde o rótulo na tela, mas mantém para leitor de tela (ex.: busca numa barra de ferramentas). */
  isHidden?: boolean;
};

export function Label({ isRequired, isHidden, className, children, ...props }: LabelProps) {
  return (
    <label className={cn("text-heading-xsmall text-default", isHidden && "sr-only", className)} {...props}>
      {children}
      {isRequired && (
        <span aria-hidden="true" className="ml-025 text-danger">
          *
        </span>
      )}
    </label>
  );
}

/** Orientação sobre o que preencher (formato, exemplo). Fica visível também quando há erro. */
export function HelperMessage({ className, ...props }: React.ComponentProps<"p">) {
  return <p className={cn("text-body-small text-subtlest", className)} {...props} />;
}

/** Erro de validação: diz o que está errado e como corrigir. Sempre com ícone, para não depender só da cor. */
export function ErrorMessage({ className, children, ...props }: React.ComponentProps<"p">) {
  return (
    <p className={cn("flex items-start gap-050 text-body-small text-danger", className)} {...props}>
      <Icon name="circle-alert" size="sm" />
      <span>{children}</span>
    </p>
  );
}

/**
 * Erro do campo com entrada e saída animadas (Framer Motion), no padrão de erro dos formulários do CRM (#76).
 * Sem erro, não renderiza nada.
 */
export function FieldError({ id, error }: { id: string; error?: React.ReactNode }) {
  return (
    <AnimatePresence initial={false}>
      {error ? (
        <motion.div key="erro" initial={{ opacity: 0, y: -4 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0 }} transition={{ duration: 0.15 }}>
          <ErrorMessage id={id} role="alert">
            {error}
          </ErrorMessage>
        </motion.div>
      ) : null}
    </AnimatePresence>
  );
}
