import type { Metadata } from "next";
import { ScrollToTop } from "../components/scroll-to-top";
import "./globals.css";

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
        {children}
        <ScrollToTop />
      </body>
    </html>
  );
}
