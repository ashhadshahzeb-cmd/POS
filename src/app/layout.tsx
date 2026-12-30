import type { Metadata, Viewport } from "next";
import "@fontsource-variable/archivo/wdth.css";
import "./globals.css";
import { Toaster } from "sonner";

export const metadata: Metadata = { title: { default: "Pioneer Broast", template: "%s · Pioneer Broast" }, description: "Pioneer Broast restaurant" };
export const viewport: Viewport = { width: "device-width", initialScale: 1, themeColor: "#1c1b19" };

const theme = `try{if(localStorage.getItem("pb-theme")==="dark")document.documentElement.classList.add("dark")}catch{}`;

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en" suppressHydrationWarning>
      <head><script dangerouslySetInnerHTML={{ __html: theme }} /></head>
      <body>
        {children}
        <Toaster position="top-center" richColors closeButton />
      </body>
    </html>
  );
}
