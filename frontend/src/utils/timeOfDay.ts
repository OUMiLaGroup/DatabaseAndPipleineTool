import type { TimeOfDay } from "../api/types";

// Day/night tag labels (CS4273_S3_Ticket 2)
export const TIME_OF_DAY_LABELS: Record<TimeOfDay, string> = {
  daytime: "Daytime",
  night_time: "Night time",
  mixed: "Day + night",
};
