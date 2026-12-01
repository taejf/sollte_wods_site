import type { Metadata } from 'next'
import localFont from 'next/font/local'
import Script from 'next/script'
import ThemeInit from '@/components/ThemeInit'
import './globals.css'

/** Modo oscuro forzado en todo el sitio. */
const THEME_BOOT_SCRIPT = `(function(){try{document.documentElement.classList.add('dark');}catch(e){document.documentElement.classList.add('dark');}})();`

const nunito = localFont({
  src: [
    {
      path: '../assets/fonts/Nunito/Nunito-VariableFont_wght.ttf',
      weight: '200 1000',
      style: 'normal',
    },
    {
      path: '../assets/fonts/Nunito/Nunito-Italic-VariableFont_wght.ttf',
      weight: '200 1000',
      style: 'italic',
    },
  ],
  variable: '--font-nunito',
  display: 'swap',
})

const bebasNeue = localFont({
  src: '../assets/fonts/Bebas_Neue/BebasNeue-Regular.ttf',
  weight: '400',
  style: 'normal',
  variable: '--font-bebas-neue',
  display: 'swap',
})

const jingleWish = localFont({
  src: [
    {
      path: '../assets/fonts/jingle_wish/Jingle Wish Demo.ttf',
      weight: '400',
      style: 'normal',
    },
    {
      path: '../assets/fonts/jingle_wish/Jingle Wish Italic Demo.ttf',
      weight: '400',
      style: 'italic',
    },
  ],
  variable: '--font-jingle-wish',
  display: 'swap',
})

const stardust = localFont({
  src: '../assets/fonts/stardust/Stardust Christmas.ttf',
  weight: '400',
  style: 'normal',
  variable: '--font-stardust',
  display: 'swap',
})

const snow = localFont({
  src: '../assets/fonts/snow/Christmas-Snow.ttf',
  weight: '400',
  style: 'normal',
  variable: '--font-snow',
  display: 'swap',
})

const snowinter = localFont({
  src: '../assets/fonts/snowinter/Snowinter-Free-For-Personal-Use.ttf',
  weight: '400',
  style: 'normal',
  variable: '--font-snowinter',
  display: 'swap',
})

export const metadata: Metadata = {
  title: 'Sollte WODs',
  description: 'WOD del día - Sollte',
}

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode
}>) {
  return (
    <html
      lang="es"
      suppressHydrationWarning
      className={`${nunito.variable} ${bebasNeue.variable} ${jingleWish.variable} ${stardust.variable} ${snow.variable} ${snowinter.variable}`}
    >
      <head>
        <Script id="theme-boot" strategy="beforeInteractive">
          {THEME_BOOT_SCRIPT}
        </Script>
      </head>
      <body suppressHydrationWarning className="antialiased">
        <ThemeInit />
        {children}
      </body>
    </html>
  )
}
