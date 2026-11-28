/**
 * Agendamento amigável dos crons (módulo puro da central `@nandobfer/integracoes`): tipos, validação, próxima
 * execução, janela de horário (ZC-64) e descrição legível. Horários no fuso de Brasília.
 */
export {
    DEFAULT_SCHEDULE_WINDOW,
    describeSchedule,
    isOutsideWindow,
    isOutsideWindowAt,
    isSecondsSchedule,
    isValidTime,
    nextRunAt,
    SCHEDULE_TIMEZONE,
    SCHEDULE_TYPE_LABELS,
    scheduleSignature,
    validateSchedule,
    WEEKDAY_LABELS,
    WEEKDAY_SHORT_LABELS,
    zonedWallTimeToDate,
    type Schedule,
    type ScheduleType,
    type ScheduleWindow,
} from "@nandobfer/integracoes"
