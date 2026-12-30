import { audit } from "./audit";
import { hashPassword, verifyPassword, type Actor } from "./auth";
import { db } from "./db";
import { AppError } from "./errors";

export async function changeOwnPassword(actor: Actor, current: string, next: string) {
  const u = await db.user.findUniqueOrThrow({ where: { id: actor.id } });
  if (!(await verifyPassword(current, u.passwordHash))) throw new AppError("Your current password is not right.");
  if (current === next) throw new AppError("Choose a password different from the current one.");
  const passwordHash = await hashPassword(next);
  await db.$transaction(async (tx) => {
    await tx.user.update({ where: { id: actor.id }, data: { passwordHash, mustChangePassword: false } });
    await tx.session.deleteMany({ where: { userId: actor.id } });
    await audit(tx, actor, "staff.password_changed", "User", actor.id, `${actor.name} changed their password`);
  });
}
