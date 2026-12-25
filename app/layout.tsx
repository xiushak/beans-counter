import type { Metadata } from "next";
import { ScrollToTop } from "../components/scroll-to-top";
import "./globals.css";
import { IllustrationPaints } from "@/lib/delights/shared/illustration-paints";
import { ConfirmedDelights } from "@/lib/delights/contextual/confirmed-delights";

export const metadata: Metadata = {
  title: "Beans Counter",
  description: "A private dashboard for reviewing monthly spending.",
  icons: { icon: { url: "/delights/beansprout-paw.svg", type: "image/svg+xml" } },
  robots: { index: false, follow: false },
};

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html lang="en">
      <body>
        <IllustrationPaints />
        {children}
        <ScrollToTop />
        <ConfirmedDelights />
      </body>
    </html>
  );
}
