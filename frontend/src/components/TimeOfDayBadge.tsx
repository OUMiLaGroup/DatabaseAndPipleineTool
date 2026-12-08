import type { TimeOfDay } from "../api/types";
import { TIME_OF_DAY_LABELS } from "../utils/timeOfDay";

// Day/night tag (CS4273_S3_Ticket 2). Shown on route and segment thumbnails.

const ICONS: Record<TimeOfDay, string> = {
  daytime: "☀",
  night_time: "☾",
  mixed: "◐",
};

export function TimeOfDayBadge({
  timeOfDay,
  counts,
}: {
  timeOfDay: TimeOfDay | null | undefined;
  counts?: { daytime: number; night_time: number } | null;
}) {
  if (!timeOfDay) return null;
  const title = counts
    ? `${TIME_OF_DAY_LABELS[timeOfDay]}: ${counts.daytime} daytime / ${counts.night_time} night-time images`
    : TIME_OF_DAY_LABELS[timeOfDay];
  return (
    <span
      title={title}
      style={{
        display: "inline-flex",
        alignItems: "center",
        gap: "4px",
        padding: "2px 6px",
        backgroundColor: "var(--bg-inverse)",
        color: "var(--text-on-inverse)",
        fontFamily: "var(--font-mono)",
        fontSize: "10px",
        fontWeight: 700,
        letterSpacing: "0.04em",
        textTransform: "uppercase",
        lineHeight: 1.4,
      }}
    >
      <span aria-hidden="true">{ICONS[timeOfDay]}</span>
      {TIME_OF_DAY_LABELS[timeOfDay]}
    </span>
  );
}
