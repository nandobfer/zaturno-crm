import { Icon } from "@/components/zaturno/icons/icon";
import type { IconName } from "@/components/zaturno/icons/registry";
import { fromIsoDateTime } from "@/lib/zaturno/date";
import { cn } from "@/lib/zaturno/utils";
import type { StatusAppearance } from "./lozenge";

export type TimelineEvent = {
  id: string;
  /** O que aconteceu: "Pagamento aprovado". */
  title: string;
  description?: React.ReactNode;
  /** Quando: data e hora (ISO, como "2026-10-12T14:30"). */
  date: string;
  /** Quem fez: "Ana Souza (Financeiro)". */
  actor?: string;
  /** Papel do evento, que dá a cor do marcador. */
  appearance?: StatusAppearance;
  icon?: IconName;
};

export type TimelineProps = {
  /** Nome do histórico, para leitor de tela: "Histórico do pagamento". */
  label: string;
  events: TimelineEvent[];
  className?: string;
};

const markerClasses: Record<StatusAppearance, string> = {
  neutral: "bg-neutral text-icon-subtle",
  information: "bg-information text-icon-information",
  warning: "bg-warning text-icon-warning",
  success: "bg-success text-icon-success",
  danger: "bg-danger text-icon-danger",
  discovery: "bg-discovery text-icon-discovery",
};

const defaultIcons: Record<StatusAppearance, IconName> = {
  neutral: "clock",
  information: "info",
  warning: "triangle-alert",
  success: "circle-check",
  danger: "circle-x",
  discovery: "megaphone",
};

const dateFormat = new Intl.DateTimeFormat("pt-BR", { day: "2-digit", month: "2-digit", year: "numeric", hour: "2-digit", minute: "2-digit" });

/** Histórico de um registro, do mais recente para o mais antigo: o que aconteceu, quando e quem fez. */
export function Timeline({ label, events, className }: TimelineProps) {
  return (
    <ol aria-label={label} className={cn("flex flex-col", className)}>
      {events.map((event, i) => {
        const appearance = event.appearance ?? "neutral";
        const isLast = i === events.length - 1;
        return (
          <li key={event.id} className="relative flex gap-150 pb-300 last:pb-0">
            {!isLast && <span aria-hidden="true" className="absolute top-400 bottom-050 left-[0.9375rem] w-025 bg-neutral-hovered" />}
            <span aria-hidden="true" className={cn("relative inline-flex size-400 shrink-0 items-center justify-center rounded-circle", markerClasses[appearance])}>
              <Icon name={event.icon ?? defaultIcons[appearance]} size="sm" />
            </span>
            <div className="flex min-w-0 flex-col gap-025 pt-050">
              <p className="text-body font-semibold text-default">{event.title}</p>
              <p className="text-body-small text-subtlest">
                <time dateTime={event.date}>{dateFormat.format(fromIsoDateTime(event.date))}</time>
                {event.actor && <> · {event.actor}</>}
              </p>
              {event.description && <div className="mt-050 text-body text-subtle">{event.description}</div>}
            </div>
          </li>
        );
      })}
    </ol>
  );
}
