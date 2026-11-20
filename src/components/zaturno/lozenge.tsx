import { cva } from "class-variance-authority";
import { Icon } from "@/components/zaturno/icons/icon";
import type { IconName } from "@/components/zaturno/icons/registry";
import { cn } from "@/lib/zaturno/utils";

/**
 * Papéis de status, com significado fixo em todo o grupo:
 * neutral (rascunho, cancelado, inativo) · information (em andamento, integrado) · warning (pendente de ação,
 * divergência) · success (aprovado, pago) · danger (reprovado, vencido) · discovery (aguardando decisão, novo).
 */
export type StatusAppearance = "neutral" | "information" | "warning" | "success" | "danger" | "discovery";

/** Adaptação do CRM (ADR 0005, acabamento da #186): status em pílula. */
const lozengeVariants = cva(
  "inline-flex h-250 max-w-full shrink-0 items-center gap-050 rounded-circle px-100 text-heading-xxsmall whitespace-nowrap",
  {
    variants: {
      appearance: {
        neutral: "",
        information: "",
        warning: "",
        success: "",
        danger: "",
        discovery: "",
      },
      isBold: { true: "text-inverse", false: "" },
    },
    compoundVariants: [
      { appearance: "neutral", isBold: false, className: "bg-neutral text-subtle" },
      { appearance: "information", isBold: false, className: "bg-information text-information" },
      { appearance: "warning", isBold: false, className: "bg-warning text-warning" },
      { appearance: "success", isBold: false, className: "bg-success text-success" },
      { appearance: "danger", isBold: false, className: "bg-danger text-danger" },
      { appearance: "discovery", isBold: false, className: "bg-discovery text-discovery" },
      { appearance: "neutral", isBold: true, className: "bg-neutral-bold" },
      { appearance: "information", isBold: true, className: "bg-information-bold" },
      { appearance: "warning", isBold: true, className: "bg-warning-bold" },
      { appearance: "success", isBold: true, className: "bg-success-bold" },
      { appearance: "danger", isBold: true, className: "bg-danger-bold" },
      { appearance: "discovery", isBold: true, className: "bg-discovery-bold" },
    ],
    defaultVariants: { appearance: "neutral", isBold: false },
  },
);

export type LozengeProps = Omit<React.ComponentProps<"span">, "children"> & {
  /** Rótulo do status, curto: "Aprovada", "Aguardando financeiro". */
  children: string;
  appearance?: StatusAppearance;
  /** Versão forte, para o status que precisa chamar atenção na tela. Use pouco. */
  isBold?: boolean;
  /** Ícone opcional antes do rótulo. */
  icon?: IconName;
};

/** Status de um registro. O rótulo é sempre texto: a cor reforça, nunca substitui. */
export function Lozenge({ appearance = "neutral", isBold = false, icon, className, children, ...props }: LozengeProps) {
  return (
    <span className={cn(lozengeVariants({ appearance, isBold }), className)} {...props}>
      {icon && <Icon name={icon} size="sm" />}
      {/* Rótulos longos são cortados; o texto inteiro fica no title. */}
      <span className="truncate" title={children}>
        {children}
      </span>
    </span>
  );
}
