import { cn } from "@/lib/zaturno/utils";

export type DataBlockItem = {
  label: string;
  /** Valor. Vazio (null, undefined ou "") mostra emptyText, nunca um espaço em branco. */
  value?: React.ReactNode;
  /** Números e valores: dígitos de largura fixa. */
  isNumeric?: boolean;
  /** Ocupa a largura toda (observações, endereço). */
  isFullWidth?: boolean;
};

export type DataBlockProps = {
  items: DataBlockItem[];
  /** Colunas a partir de telas médias. Em telas estreitas, sempre uma. */
  columns?: 1 | 2 | 3 | 4;
  /** Texto para valores vazios. */
  emptyText?: string;
  className?: string;
};

const columnClasses = { 1: "", 2: "sm:grid-cols-2", 3: "sm:grid-cols-2 lg:grid-cols-3", 4: "sm:grid-cols-2 lg:grid-cols-4" };

/** Pares rótulo e valor, para os detalhes de um registro (lista de definições). */
export function DataBlock({ items, columns = 2, emptyText = "Não informado", className }: DataBlockProps) {
  return (
    <dl className={cn("grid grid-cols-1 gap-x-300 gap-y-200", columnClasses[columns], className)}>
      {items.map((item) => {
        const empty = item.value === undefined || item.value === null || item.value === "";
        return (
          <div key={item.label} className={cn("flex min-w-0 flex-col gap-025", item.isFullWidth && "col-span-full")}>
            <dt className="text-body-small text-subtle">{item.label}</dt>
            <dd className={cn("text-body", empty ? "text-subtlest" : "text-default", item.isNumeric && "tabular-nums")}>
              {empty ? emptyText : item.value}
            </dd>
          </div>
        );
      })}
    </dl>
  );
}
