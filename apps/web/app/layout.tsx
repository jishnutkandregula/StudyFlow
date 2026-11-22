import type { Metadata, Viewport } from "next";
import { Geist, Geist_Mono } from "next/font/google";
import "./styles.css";
import "./luxury.css";

// Fonts are downloaded at build time and served from this origin, so there is
// no request to Google from the student's browser and no layout shift.
const sans = Geist({ subsets: ["latin"], variable: "--font-geist", display: "swap" });
const mono = Geist_Mono({ subsets: ["latin"], variable: "--font-geist-mono", display: "swap" });

export const metadata: Metadata = {
  title: "StudyFlow — Find your way through a changing week",
  description: "An academic recovery engine. Understand your workload and capacity with Flow Health, then review a recovery plan when your week changes.",
};

export const viewport: Viewport = {
  themeColor: [
    { media: "(prefers-color-scheme: light)", color: "#f7f6f2" },
    { media: "(prefers-color-scheme: dark)", color: "#08080d" },
  ],
};

// Runs before the first paint so the page never flashes the wrong theme.
// A saved choice wins; new visits use the primary dark palette.
const themeScript = `(function(){var d=document.documentElement;d.classList.add("js");var s=null;try{s=localStorage.getItem("sf-theme")}catch(e){}d.dataset.theme=s==="light"?"light":"dark"})()`;

export default function RootLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  // Browser extensions such as Grammarly can add attributes to <body> before React
  // hydrates, and the theme script sets data-theme on <html>. Neither affects React.
  return (
    <html lang="en" className={`${sans.variable} ${mono.variable}`} suppressHydrationWarning>
      <head>
        <script dangerouslySetInnerHTML={{ __html: themeScript }} />
      </head>
      <body suppressHydrationWarning>{children}</body>
    </html>
  );
}
