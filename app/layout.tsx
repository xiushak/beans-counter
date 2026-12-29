import { DisplayProvider } from "@/components/display-preferences";
import type { Metadata } from "next";
import { ScrollToTop } from "../components/scroll-to-top";
import "./globals.css";
import { ConfirmedDelights } from "@/lib/delights/contextual/confirmed-delights";
import { artworkStyles, defaultTheme, themes, themeStorageKey } from "@/lib/themes/catalog";
import { ThemeProvider } from "@/lib/themes/provider";

export const metadata: Metadata = {
  title: "Beans Counter",
  description: "A private dashboard for reviewing monthly spending.",
  icons: { icon: defaultTheme.art.logo },
  robots: { index: false, follow: false },
};

// Apply the saved palette before first paint without making the root layout dynamic.
const ids = themes.map(theme => theme.id);
const initializeTheme = `try {
  const id = localStorage.getItem(${JSON.stringify(themeStorageKey)});
  if (${JSON.stringify(ids)}.includes(id)) document.documentElement.dataset.theme = id;
} catch {}
try {
  if (JSON.parse(localStorage.getItem("beans:display"))?.privacy) document.documentElement.dataset.private = "on";
} catch {}`;

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html lang="en" data-theme={defaultTheme.id} suppressHydrationWarning>
      <head>
        <style>{artworkStyles}</style>
        <script dangerouslySetInnerHTML={{ __html: initializeTheme }} />
      </head>
      <body>
        <ThemeProvider>
          <DisplayProvider>{children}</DisplayProvider>
          <ScrollToTop />
          <ConfirmedDelights />
        </ThemeProvider>
      </body>
    </html>
  );
}
