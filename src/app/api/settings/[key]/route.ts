import { z } from "zod";
import { isSettingKey, settingsSchema } from "@/lib/settings-schema";
import { audit, publish } from "@/server/audit";
import { db } from "@/server/db";
import { notFound } from "@/server/errors";
import { route } from "@/server/http";
import { getSettings } from "@/server/settings";

export const PUT = route({ perm: "settings.manage", body: z.unknown() }, ({ user, params, body }) => {
  const key = params.key;
  if (!isSettingKey(key)) throw notFound("Setting");
  const value = settingsSchema[key].parse(body);
  return db.$transaction(async (tx) => {
    const before = (await getSettings(tx))[key];
    await tx.setting.upsert({ where: { key }, create: { key, value }, update: { value } });
    await audit(tx, user, "settings.changed", "Setting", key, `${key} settings changed`, { before, after: value });
    await publish(tx, { t: "settings" });
    return value;
  });
});
