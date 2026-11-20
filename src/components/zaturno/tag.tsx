import { cn } from "@/lib/zaturno/utils";

/** Matizes de categoria (color.*.accent.*). Nunca para status: status usa o Lozenge. */
export type TagColor = "red" | "orange" | "yellow" | "lime" | "green" | "teal" | "blue" | "purple" | "magenta" | "gray";

/* Classes escritas por extenso para o Tailwind encontrá-las (nomes montados em tempo de execução não geram CSS). */
const colorClasses: Record<TagColor, { chip: string; dot: string }> = {
  red: { chip: "bg-accent-red-subtler text-accent-red", dot: "bg-accent-red-bolder" },
  orange: { chip: "bg-accent-orange-subtler text-accent-orange", dot: "bg-accent-orange-bolder" },
  yellow: { chip: "bg-accent-yellow-subtler text-accent-yellow", dot: "bg-accent-yellow-bolder" },
  lime: { chip: "bg-accent-lime-subtler text-accent-lime", dot: "bg-accent-lime-bolder" },
  green: { chip: "bg-accent-green-subtler text-accent-green", dot: "bg-accent-green-bolder" },
  teal: { chip: "bg-accent-teal-subtler text-accent-teal", dot: "bg-accent-teal-bolder" },
  blue: { chip: "bg-accent-blue-subtler text-accent-blue", dot: "bg-accent-blue-bolder" },
  purple: { chip: "bg-accent-purple-subtler text-accent-purple", dot: "bg-accent-purple-bolder" },
  magenta: { chip: "bg-accent-magenta-subtler text-accent-magenta", dot: "bg-accent-magenta-bolder" },
  gray: { chip: "bg-accent-gray-subtler text-accent-gray", dot: "bg-accent-gray-bolder" },
};

export type TagProps = Omit<React.ComponentProps<"span">, "children"> & {
  /** Nome da categoria: "Soja", "CIF", "Filial". */
  children: string;
  color?: TagColor;
  /** Marcador colorido antes do nome. Ajuda a ligar a etiqueta à legenda de um gráfico. */
  hasDot?: boolean;
};

/** Etiqueta de categoria (produto, tipo de contrato, cargo). */
export function Tag({ color = "gray", hasDot = false, className, children, ...props }: TagProps) {
  const classes = colorClasses[color];
  return (
    <span
      className={cn(
        "inline-flex h-250 max-w-full shrink-0 items-center gap-075 rounded-circle px-100 text-body-small whitespace-nowrap",
        classes.chip,
        className,
      )}
      {...props}
    >
      {hasDot && <span aria-hidden="true" className={cn("size-2 shrink-0 rounded-circle", classes.dot)} />}
      <span className="truncate" title={children}>
        {children}
      </span>
    </span>
  );
}
