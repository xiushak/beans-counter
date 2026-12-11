import type { Metadata } from "next";
import "./globals.css";

export const metadata: Metadata = {
  title: "Beans Counter",
  description: "A private dashboard for reviewing monthly spending.",
  robots: { index: false, follow: false },
};

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html lang="en">
      <body>{children}</body>
    </html>
  );
}
