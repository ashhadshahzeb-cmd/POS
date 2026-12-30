import { SlipHost } from "@/components/orders/slip";
import { SessionProvider } from "@/components/session";
import { Shell } from "@/components/shell";
import { requirePage } from "@/server/page-auth";
import { getSettings, today } from "@/server/settings";

export default async function StaffLayout({ children }: { children: React.ReactNode }) {
  const user = await requirePage();
  const s = await getSettings();
  return (
    <SessionProvider value={{ id: user.id, name: user.name, role: user.roleName, permissions: [...user.permissions], currency: s.restaurant.currency, timezone: s.restaurant.timezone, day: today(s), labels: s.statuses, brand: { name: s.restaurant.name, logoId: s.restaurant.logoId } }}>
      <Shell>{children}</Shell>
      <SlipHost />
    </SessionProvider>
  );
}
