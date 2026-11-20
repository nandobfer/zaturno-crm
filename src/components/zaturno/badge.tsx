import { cn } from "@/lib/zaturno/utils";

export type BadgeProps = Omit<React.ComponentProps<"span">, "children"> & {
  /** Quantidade. Acima de max, mostra "max+" (ex.: 99+). */
  count: number;
  max?: number;
  /** neutral para contagens; brand para novidades; danger para itens que exigem ação. */
  appearance?: "neutral" | "brand" | "danger";
  /** Texto para leitor de tela, com a quantidade: "3 pendentes". Sem ele, lê só o número. */
  label?: string;
};

const appearanceClasses = {
  neutral: "bg-neutral text-subtle",
  brand: "bg-brand-bold text-inverse",
  danger: "bg-danger-bold text-inverse",
};

const numberFormat = new Intl.NumberFormat("pt-BR");

/** Contador ao lado de um item de menu, aba ou título. */
export function Badge({ count, max = 99, appearance = "neutral", label, className, ...props }: BadgeProps) {
  const text = count > max ? `${numberFormat.format(max)}+` : numberFormat.format(count);
  return (
    <span
      className={cn(
        "inline-flex h-250 min-w-250 shrink-0 items-center justify-center rounded-circle px-075 text-heading-xxsmall tabular-nums",
        appearanceClasses[appearance],
        className,
      )}
      {...props}
    >
      <span aria-hidden={label ? true : undefined}>{text}</span>
      {label && <span className="sr-only">{label}</span>}
    </span>
  );
}
