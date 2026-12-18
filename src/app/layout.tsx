import type { Metadata } from "next";
import "./globals.css";

export const metadata: Metadata = {
  title: "INDOORLABS — 8086 virtual lab",
  description: "Run every 8086 microprocessor lab experiment in your browser, on a laptop or a phone. Developed at IIIT Allahabad.",
};

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html lang="en" className="h-full antialiased">
      <body className="min-h-full flex flex-col">{children}</body>
    </html>
  );
}
