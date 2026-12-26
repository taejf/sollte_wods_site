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

/** Demo sin números ni signos: se limita a letras para que el resto use la fuente de respaldo. */
const blueMirage = localFont({
  src: '../assets/fonts-new-year/blue-mirage-demo/Blue Mirage DEMO.ttf',
  weight: '400',
  style: 'normal',
  variable: '--font-blue-mirage',
  display: 'swap',
  adjustFontFallback: false,
  declarations: [{ prop: 'unicode-range', value: 'U+20, U+41-5A, U+61-7A' }],
})

const lovelyChristmas = localFont({
  src: '../assets/fonts-new-year/lovely-christmas/Lovely Christmas.ttf',
  weight: '400',
  style: 'normal',
  variable: '--font-lovely-christmas',
  display: 'swap',
  adjustFontFallback: false,
})

const sunriseSunday = localFont({
  src: '../assets/fonts-new-year/sunrise-sunday-personal-use/SunriseSunday.ttf',
  weight: '400',
  style: 'normal',
  variable: '--font-sunrise-sunday',
  display: 'swap',
})

const holinaJourney = localFont({
  src: '../assets/fonts-new-year/holina-journey/Holina Journey.otf',
  weight: '400',
  style: 'normal',
  variable: '--font-holina-journey',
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
      className={`${nunito.variable} ${bebasNeue.variable} ${blueMirage.variable} ${lovelyChristmas.variable} ${sunriseSunday.variable} ${holinaJourney.variable}`}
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
