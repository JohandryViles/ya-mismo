import type { Metadata, Viewport } from "next";
import { Geist } from "next/font/google";
import "./globals.css";

const geistSans = Geist({ variable: "--font-geist-sans", subsets: ["latin"] });

export const metadata: Metadata = {
  title: "Ya Mismo · Cortes de agua y luz en vivo",
  description:
    "Mapa colaborativo en tiempo real de cortes de agua y luz. Nace en Manta, Ecuador, para cualquier ciudad donde 'ya mismo' no es una hora. Live crowd-sourced water & power outage map.",
  openGraph: {
    title: "Ya Mismo · Cortes de agua y luz en vivo",
    description:
      "Mapa colaborativo en tiempo real de cortes de agua y luz. Nace en Manta, Ecuador, para cualquier ciudad donde 'ya mismo' no es una hora. Live crowd-sourced water & power outage map.",
    type: "website",
  },
};

export const viewport: Viewport = {
  themeColor: "#0b1020",
  colorScheme: "dark",
  width: "device-width",
  initialScale: 1,
  viewportFit: "cover",
};

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html lang="es" className={`${geistSans.variable} h-full antialiased`} suppressHydrationWarning>
      <head>
        {/* Aplica el tema guardado (o el del sistema) antes del primer pintado */}
        <script
          dangerouslySetInnerHTML={{
            __html: `try{var t=localStorage.getItem("ym-theme");if(t!=="light"&&t!=="dark")t=matchMedia("(prefers-color-scheme: light)").matches?"light":"dark";document.documentElement.dataset.theme=t}catch(e){}`,
          }}
        />
      </head>
      <body className="h-full overflow-hidden">{children}</body>
    </html>
  );
}
