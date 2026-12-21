import type { Metadata, Viewport } from "next";
import "@/styles/tokens.css";
import "@/styles/base.css";
import "@/styles/motion.css";
import "@/styles/components.css";
import "@/styles/screens.css";
import ServiceWorker from "@/components/ServiceWorker";
import Ambient from "@/components/Ambient";
import Motion from "@/components/Motion";

export const metadata: Metadata = {
  title: "gomii — level up your real life",
  description: "Small, real tasks that grow eight stats: cook, learn, move, save, connect. A fresh hand of tasks every day.",
  manifest: "/manifest.webmanifest",
  appleWebApp: { capable: true, statusBarStyle: "default", title: "gomii" },
  icons: { icon: "/icons/wisp-192.png", apple: "/icons/wisp-180.png" },
};

export const viewport: Viewport = {
  themeColor: [
    { media: "(prefers-color-scheme: light)", color: "#f3f4f8" },
    { media: "(prefers-color-scheme: dark)", color: "#12131c" },
  ],
  width: "device-width",
  initialScale: 1,
  viewportFit: "cover",
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en">
      <head>
        <link rel="preconnect" href="https://fonts.googleapis.com" />
        <link rel="preconnect" href="https://fonts.gstatic.com" crossOrigin="" />
        <link
          href="https://fonts.googleapis.com/css2?family=Exo+2:wght@200;300;400;500;600;700&family=Nunito+Sans:opsz,wght@6..12,400;6..12,600;6..12,700;6..12,800&family=Noto+Color+Emoji&display=swap"
          rel="stylesheet"
        />
      </head>
      <body>
        <Ambient />
        {children}
        <Motion />
        <ServiceWorker />
      </body>
    </html>
  );
}
