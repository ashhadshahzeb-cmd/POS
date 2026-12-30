import { businessDateOf } from "@/lib/dates";
import { SETTING_KEYS, defaultSettings, settingsSchema, type Settings } from "@/lib/settings-schema";
import { db, type Tx } from "./db";

export async function getSettings(tx: Tx = db): Promise<Settings> {
  const saved = new Map((await tx.setting.findMany()).map((r) => [r.key, r.value]));
  const defaults = defaultSettings();
  return Object.fromEntries(
    SETTING_KEYS.map((k) => {
      const parsed = settingsSchema[k].safeParse(saved.get(k) ?? {});
      return [k, parsed.success ? parsed.data : defaults[k]];
    }),
  ) as Settings;
}

/** Today's trading day, which runs past midnight until the configured start hour. */
export const today = (s: Settings, at = new Date()) => businessDateOf(at, s.restaurant.timezone, s.restaurant.dayStartHour);
