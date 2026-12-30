import type { Metadata, Viewport } from "next";
import { Anybody, Instrument_Sans, Martian_Mono } from "next/font/google";
import "./globals.css";

const display = Anybody({ variable: "--font-anybody", subsets: ["latin", "latin-ext"], axes: ["wdth"] });
const ui = Instrument_Sans({ variable: "--font-ui", subsets: ["latin", "latin-ext"] });
const data = Martian_Mono({ variable: "--font-data", subsets: ["latin", "latin-ext"], axes: ["wdth"] });

export const metadata: Metadata = {
  title: { default: "Readmoth", template: "%s · Readmoth" },
  description: "For people who own their books. Photograph your shelves and Readmoth catalogues them.",
};

export const viewport: Viewport = {
  themeColor: [
    { media: "(prefers-color-scheme: light)", color: "#ffffff" },
    { media: "(prefers-color-scheme: dark)", color: "#0b0f0e" },
  ],
};

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html lang="en" className={`${display.variable} ${ui.variable} ${data.variable} h-full antialiased`}>
      <body className="min-h-full">{children}</body>
    </html>
  );
}
