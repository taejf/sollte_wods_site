'use client'

import Image from 'next/image'
import { useRouter } from 'next/navigation'
import {
  Fragment,
  createContext,
  useCallback,
  useContext,
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
} from 'react'
import {
  checkIsAdmin,
  consumeExplicitLogoutIntent,
  ensureSignedOutAndClearTransientAuthState,
  getStoredDashboardPin,
  invalidateStoredDashboardPinIfAuthRejected,
  loginWithPin,
  logoutUser,
  markExplicitLogoutIntent,
  onAuthChange,
} from '@/lib/auth'
import {
  clampSessionCurrentIndex,
  subscribeControlSession,
  updateControlSession,
} from '@/lib/control-session'
import {
  getOrCreateSessionDeviceId,
  registerSessionPresenceHeartbeat,
  type SessionPresencePeer,
  subscribeSessionPresence,
} from '@/lib/control-session-presence'
import type { WodDoc, WodsApiResponse } from '@/lib/wod'
import newYearBg1 from '@/assets/new-year/1.jpg'
import newYearBg2 from '@/assets/new-year/2.jpg'
import newYearBg3 from '@/assets/new-year/3.jpg'
import newYearBg4 from '@/assets/new-year/4.jpg'
import newYearBg5 from '@/assets/new-year/5.jpg'
import newYearBg6 from '@/assets/new-year/6.jpg'
import newYearsEveBg from '@/assets/new-year/crossfit.jpeg'

const NEW_YEAR_BACKGROUNDS = [
  newYearBg1,
  newYearBg2,
  newYearBg3,
  newYearBg4,
  newYearBg5,
  newYearBg6,
] as const

const NEW_YEAR_TITLE_FONTS = [
  'font-blue-mirage',
  'font-lovely-christmas',
  'font-sunrise-sunday',
  'font-holina-journey',
] as const

type TitleFontClass = (typeof NEW_YEAR_TITLE_FONTS)[number]

const TitleFontClassContext = createContext<TitleFontClass>(NEW_YEAR_TITLE_FONTS[0])

function pickRandom<T>(options: readonly T[]): T {
  return options[Math.floor(Math.random() * options.length)]
}

/** Vista especial 31/12/2026: título, subtítulo y pesos propios en el METCON. */
const NEW_YEARS_EVE_METCON_HEADING = {
  title: 'Chao con Adiós 2026 🤍 SFW',
  subtitle: 'For time - Time cap 40 min',
  weights: ['165/145/125/105', '125/105/85/65'],
  weightColor: '#FFD700',
}

type SectionHeading = typeof NEW_YEARS_EVE_METCON_HEADING

/** Usa el día local, igual que `filterWodsByDate`. */
function isNewYearsEveWodDate(wodDate: WodDoc['wodDate']): boolean {
  if (!wodDate) return false
  const d = new Date(wodDate)
  return d.getFullYear() === 2026 && d.getMonth() === 11 && d.getDate() === 31
}

/** Líneas del WOD que ese día no van en la lista: ya salen en la cabecera, o son "Partner wod". */
function isNewYearsEveHiddenLine(line: string): boolean {
  if (PARTNER_WOD_REGEX.test(line)) return true
  if (/^\W*chao\s+con\s+adi[oó]s\b/i.test(line)) return true
  if (/for\s*time|time\s*cap/i.test(line)) {
    const rest = line.replace(/for\s*time|time\s*cap|\b40\b|\bmin(utos|utes|s)?\b/gi, '')
    return !/[a-z0-9]/i.test(rest)
  }
  return false
}

/** Quita de una línea los pesos que ya salen en la cabecera; queda vacía si no traía nada más. */
function stripNewYearsEveWeights(line: string): string {
  const unit = '(?:\\s*(?:lbs?|libras|#)(?![a-z]))?'
  const weights = NEW_YEARS_EVE_METCON_HEADING.weights
    .map((values) => values.split('/').join('\\s*[/-]\\s*'))
    .join('|')
  const pattern = new RegExp(`(?<!\\d)(?:${weights})(?!\\d)${unit}`, 'gi')
  const stripped = line.replace(pattern, ' ')
  if (stripped === line) return line
  const text = stripped
    .replace(/\(\W*\)/g, ' ')
    .replace(/\s+/g, ' ')
    .replace(/[\s/,;:@|–-]+$/, '')
    .trim()
  return /[\p{L}\d]/u.test(text) ? text : ''
}

/** Parte el chipper en ida, punto de quiebre (squat clean) y vuelta. */
function splitChipperAtSquatClean(items: string[]) {
  const pivot = items.findIndex((item) => /\bsquat\s*cleans?\b/i.test(item))
  if (pivot <= 0 || pivot >= items.length - 1) return null
  return { out: items.slice(0, pivot), pivot: items[pivot], back: items.slice(pivot + 1) }
}

/** Superficie e icono compartidos: flechas carrusel TV y modo control (mismo aspecto). */
const carouselArrowButtonSurfaceClassName =
  'rounded-lg bg-black/30 text-gray-100 border border-white/15 shadow-sm hover:bg-black/45 hover:border-white/25 focus:outline-none focus-visible:ring-2 focus-visible:ring-[#4A90E2] focus-visible:ring-offset-2 active:scale-[0.98] transition-all duration-200'

const carouselArrowIconClassNameTv = 'w-16 h-16 sm:w-[4.5rem] sm:h-[4.5rem] md:w-20 md:h-20'

/** Icono proporcional al carril estrecho del panel modo control. */
const carouselArrowIconClassNameControl = 'w-9 h-9 sm:w-10 sm:h-10 md:w-12 md:h-12 lg:w-14 lg:h-14'

function hexToRgb(hex: string): { r: number; g: number; b: number } {
  const normalized = hex.replace('#', '')
  return {
    r: Number.parseInt(normalized.slice(0, 2), 16),
    g: Number.parseInt(normalized.slice(2, 4), 16),
    b: Number.parseInt(normalized.slice(4, 6), 16),
  }
}

function buildNeonGlowShadow(color: string): string {
  const { r, g, b } = hexToRgb(color)
  return `0 0 6px rgba(${r},${g},${b},0.75), 0 0 14px rgba(${r},${g},${b},0.5), 0 0 26px rgba(${r},${g},${b},0.3)`
}

type DashboardTheme = {
  pageBackground: string
  sectionHeaderColor: string
  exerciseText: string
  subtitleText: string
  noteText: string
  highlightToken: string
  /** Color del "/" dentro de los números; por defecto, el mismo del número. */
  slashToken?: string
  /** Sombra para mantener legible el texto sobre fondos con zonas claras. */
  textShadow?: string
  emphasisToken: string
  blockTitleText: string
  blockSecondaryText: string
  blockMutedText: string
  partnerBadgeClass: string
}

const DEFAULT_DASHBOARD_THEME: DashboardTheme = {
  pageBackground:
    'radial-gradient(circle at 50% 28%, #2d3544 0%, #22262e 40%, #1a1a1a 68%, #121212 100%)',
  sectionHeaderColor: '#42FFFF',
  exerciseText:
    'text-gray-200 text-[1em] sm:text-[1.125em] md:text-[1.5em] lg:text-[2.5em]',
  subtitleText:
    'font-bebas font-normal tracking-wide text-gray-400 text-[1em] sm:text-[1.125em] md:text-[1.5em] lg:text-[2.5em]',
  noteText:
    'text-gray-200 text-[0.95em] sm:text-[1em] md:text-[1.2em] lg:text-[1.7em] font-medium',
  highlightToken: '#FF3347',
  emphasisToken: '#22E568',
  blockTitleText: 'text-[#333] dark:text-gray-200',
  blockSecondaryText: 'text-[#333] dark:text-gray-200',
  blockMutedText: 'text-[#666] dark:text-gray-400',
  partnerBadgeClass:
    'inline-flex items-center rounded-full border border-[#42FFFF]/60 bg-[#42FFFF]/10 px-3 py-1 text-xs font-semibold uppercase tracking-wider text-[#7AFFFF] shadow-[0_0_10px_rgba(66,255,255,0.35)] sm:text-sm md:text-base',
}

/** Tema rosa amor/amistad para el 19/09/2026: fondo oscuro rosa para logo claro y texto legible. */
const PINK_LOVE_DASHBOARD_THEME: DashboardTheme = {
  pageBackground:
    'radial-gradient(circle at 58% 40%, #8f4568 0%, #6a334f 26%, #4a2338 52%, #351a28 76%, #1f0f18 100%)',
  sectionHeaderColor: '#FFB8D0',
  exerciseText:
    'text-[#FFF0F5] text-[1em] sm:text-[1.125em] md:text-[1.5em] lg:text-[2.5em]',
  subtitleText:
    'font-bebas font-normal tracking-wide text-[#F5C6D8] text-[1em] sm:text-[1.125em] md:text-[1.5em] lg:text-[2.5em]',
  noteText:
    'text-[#FFE8F0] text-[0.95em] sm:text-[1em] md:text-[1.2em] lg:text-[1.7em] font-medium',
  highlightToken: '#C7436E',
  emphasisToken: '#FFD4A8',
  blockTitleText: 'text-[#FFF8FA]',
  blockSecondaryText: 'text-[#FFE8F0]',
  blockMutedText: 'text-[#E8B4C8]',
  partnerBadgeClass:
    'inline-flex items-center rounded-full border border-[#FFB8D0]/60 bg-[#FFB8D0]/12 px-3 py-1 text-xs font-semibold uppercase tracking-wider text-[#FFF0F5] shadow-[0_0_10px_rgba(255,184,208,0.4)] sm:text-sm md:text-base',
}

/** METCON del 31/12/2026: números azul rey con "/" plateado. */
const NEW_YEARS_EVE_METCON_THEME: DashboardTheme = {
  ...DEFAULT_DASHBOARD_THEME,
  highlightToken: '#4169E1',
  slashToken: '#E6E8EE',
  textShadow: '0 0 4px #000, 0 0 10px #000, 0 0 18px #000',
}

const DashboardThemeContext = createContext(DEFAULT_DASHBOARD_THEME)

function useDashboardTheme(): DashboardTheme {
  return useContext(DashboardThemeContext)
}

type NeonOutlineHeaderSize = 'section' | 'long' | 'column'

/** Fuentes sin "ó": altura de la tilde dibujada sobre una "o" normal. */
const DRAWN_ACCENT_TOP: Partial<Record<TitleFontClass, string>> = {
  'font-blue-mirage': '-0.02em',
  'font-lovely-christmas': '-0.2em',
}

function renderTitleText(text: string, fontClass: TitleFontClass): React.ReactNode {
  const accentTop = DRAWN_ACCENT_TOP[fontClass]
  if (!accentTop) return text
  return text.split('ó').map((part, idx) => (
    <Fragment key={`${part}-${idx}`}>
      {idx > 0 && (
        <span className="relative inline-block">
          o
          <span
            aria-hidden="true"
            className="absolute inset-x-0 text-center font-sans tracking-normal"
            style={{ top: accentTop }}
          >
            ´
          </span>
        </span>
      )}
      {part}
    </Fragment>
  ))
}

/** Título neón outline (WARM UP / METCON…), blanco por defecto. */
function NeonOutlineHeader({
  label,
  color,
  size = 'section',
  uppercase = true,
  className = '',
}: {
  label: string
  color?: string
  size?: NeonOutlineHeaderSize
  uppercase?: boolean
  className?: string
}) {
  const titleFontClass = useContext(TitleFontClassContext)
  // Holina Journey es ilegible toda en mayúsculas: solo se deja la inicial.
  const isHolinaJourney = titleFontClass === 'font-holina-journey'
  const text =
    isHolinaJourney && uppercase
      ? `${label.charAt(0).toUpperCase()}${label.slice(1).toLowerCase()}`
      : label
  const sizeClasses =
    size === 'section'
      ? 'text-3xl sm:text-5xl md:text-6xl lg:text-8xl'
      : size === 'long'
        ? 'text-2xl sm:text-4xl md:text-5xl lg:text-7xl'
        : 'text-xl sm:text-3xl md:text-5xl lg:text-6xl'
  const strokeWidth = size !== 'column' ? '1.5px' : '1px'
  const solidColor = color ?? '#FFFFFF'

  return (
    <h2
      className={`m-0 w-full shrink-0 px-0 pt-2 pb-1 sm:pt-3 md:pt-4 leading-tight text-center ${titleFontClass} font-normal tracking-wider text-transparent ${uppercase && !isHolinaJourney ? 'uppercase' : ''} ${sizeClasses} ${className}`}
      style={{
        WebkitTextStroke: `${strokeWidth} ${solidColor}`,
        textShadow: buildNeonGlowShadow(solidColor),
        // Sus trazos sobresalen mucho: sin más interlineado se cortan en el borde superior.
        lineHeight: isHolinaJourney ? 1.75 : undefined,
      }}
    >
      {text.split(/(\p{Extended_Pictographic}\uFE0F?)/u).map((part, idx) =>
        // El texto es transparente (solo contorno): los emojis necesitan color propio.
        idx % 2 === 1 ? (
          <span
            key={`${part}-${idx}`}
            className="font-sans text-white"
            style={{ WebkitTextStroke: '0' }}
          >
            {part}
          </span>
        ) : (
          <Fragment key={`${part}-${idx}`}>{renderTitleText(part, titleFontClass)}</Fragment>
        )
      )}
    </h2>
  )
}

/** Subtítulo y pesos del METCON especial, en la misma fuente que los números. */
function SectionHeadingSubtitle({ heading }: { heading: SectionHeading }) {
  return (
    <div className="mt-1 text-center font-bebas font-normal leading-tight tracking-wide text-white text-lg sm:mt-2 sm:text-2xl md:text-3xl lg:text-5xl">
      <p className="m-0">{heading.subtitle}</p>
      <p className="m-0 flex flex-wrap justify-center gap-x-6">
        {heading.weights.map((values) => (
          <span key={values}>
            {values.split('/').map((weight, i) => (
              <Fragment key={weight}>
                {i > 0 && '/'}
                <span style={{ color: heading.weightColor }}>{weight}</span>
              </Fragment>
            ))}
          </span>
        ))}
      </p>
    </div>
  )
}

/** Título único encima de dos columnas (METCON / STRENGTH duales). */
function DualColumnSectionHeader({ label }: { label: string }) {
  return <NeonOutlineHeader label={label} />
}

const BLOCK_TITLE_ENDURANCE = 'Endurance'
const PARTNER_WOD_REGEX = /\bpartner\s*wod\b/i
const ACCESORIOS_SECTION_TITLE_REGEX = /^(accesorios|skills):?$/i

function buildBlocks(lines: string[]): { title: string | null; lines: string[] }[] {
  const blocks: { title: string | null; lines: string[] }[] = []
  let currentLines: string[] = []
  let currentTitle: string | null = null

  for (const line of lines) {
    const t = line.trim()
    const isSollte = /^sollte\s+functional:?/i.test(t) || /^sollte\s+funcional:?/i.test(t)
    const isAccesorios = ACCESORIOS_SECTION_TITLE_REGEX.test(t)
    const isEndurance = /\bEndurance\b/i.test(t)

    if (isSollte) {
      if (currentLines.length > 0) {
        blocks.push({
          title: currentTitle === null ? 'Crossfit' : currentTitle,
          lines: currentLines,
        })
        currentLines = []
      }
      currentTitle = /^sollte\s+funcional:?/i.test(t) ? 'Sollte funcional' : 'Sollte funcional'
    } else if (isAccesorios) {
      if (currentLines.length > 0) {
        blocks.push({ title: currentTitle, lines: currentLines })
        currentLines = []
      }
      currentTitle = /^skills:?$/i.test(t) ? 'Skills:' : 'Accesorios:'
    } else if (isEndurance) {
      if (currentLines.length > 0) {
        blocks.push({
          title: currentTitle === null ? 'Crossfit' : currentTitle,
          lines: currentLines,
        })
        currentLines = []
      }
      currentTitle = BLOCK_TITLE_ENDURANCE
      currentLines = [t]
    } else {
      currentLines.push(t)
    }
  }
  if (currentLines.length > 0) {
    blocks.push({ title: currentTitle, lines: currentLines })
  }
  return blocks
}

function blocksToLines(blocks: { title: string | null; lines: string[] }[]): string[] {
  const out: string[] = []
  for (const block of blocks) {
    if (block.title === 'Sollte funcional') out.push('Sollte funcional:')
    else if (block.title === 'Accesorios:') out.push('Accesorios:')
    else if (block.title === 'Skills:') out.push('Skills:')
    out.push(...block.lines)
  }
  return out
}

function removeFirstMatchingLine(lines: string[], predicate: (line: string) => boolean): string[] {
  const idx = lines.findIndex(predicate)
  if (idx < 0) return lines
  return [...lines.slice(0, idx), ...lines.slice(idx + 1)]
}

/** Debe coincidir con las clases grid de las listas de ejercicios. */
type ExerciseGridLayout = 'single' | 'twoCol' | 'threeCol'

/** Metcon: 2 columnas solo con 11+ líneas de ejercicio (sin parámetros del WOD). */
const METCON_TWO_COL_MIN_EXERCISES = 11

function getExerciseGridLayout(
  listLength: number,
  opts: {
    isEnduranceSection?: boolean
    isMetcon?: boolean
    isFuerza?: boolean
    isWarmup?: boolean
  }
): ExerciseGridLayout {
  const { isEnduranceSection, isMetcon, isFuerza, isWarmup } = opts
  if (isFuerza || isWarmup) return 'single'
  if (isMetcon || isEnduranceSection) {
    return listLength >= METCON_TWO_COL_MIN_EXERCISES ? 'twoCol' : 'single'
  }
  if (listLength <= 4) return 'single'
  if (listLength < 8) return 'twoCol'
  return 'threeCol'
}

/** Borde inferior entre líneas dentro de una sola columna. */
function isNoteLine(item: string): boolean {
  return /^\s*nota\b:?/i.test(item)
}

function isRoundLine(item: string): boolean {
  return /^\s*(?:\d+\s+)?rounds?\b/i.test(item)
}

function isFortalecimientoLine(item: string): boolean {
  return /^\s*fortalecimiento\b:?/i.test(item)
}

function isSpecialStyledLine(item: string): boolean {
  return isNoteLine(item) || isRoundLine(item) || isFortalecimientoLine(item)
}

function isForTimeLine(item: string): boolean {
  return /\bfor\s*time\b/i.test(item)
}

function isRpeLine(item: string): boolean {
  return /^\s*rpe\b/i.test(item)
}

/** Borde inferior entre líneas dentro de una sola columna. */
function exerciseGridItemBottomBorderClasses(
  index: number,
  total: number,
  item?: string,
  nextItem?: string,
  ctx?: { isFirstItem?: boolean; compactFirstItemTopSpacing?: boolean }
): string {
  if (total <= 0) return ''
  const basePad = 'py-2 sm:py-3 min-w-0 break-words'
  const basePadFirst = 'pt-0.5 pb-2 sm:pt-1 sm:pb-3 min-w-0 break-words'
  const basePadCompactFirst = '-mt-0.5 pt-0 pb-2 sm:pt-0 sm:pb-3 min-w-0 break-words'
  const notePad = 'pt-0.5 pb-1.5 sm:pt-1 sm:pb-2 min-w-0 break-words'
  const notePadFirst = 'pt-0 pb-1.5 sm:pt-0.5 sm:pb-2 min-w-0 break-words'
  const subtitlePad = 'pt-0 pb-1 sm:pt-0 sm:pb-1.5 min-w-0 break-words'
  const subtitlePadCompactFirst = '-mt-0.5 pt-0 pb-1 sm:pt-0 sm:pb-1.5 min-w-0 break-words'
  const beforeNotePad = 'pt-2 pb-0.5 sm:pt-3 sm:pb-1 min-w-0 break-words'
  /** Surco con relieve: sombra interior + filo claro (modo claro / oscuro). */
  const b =
    "relative border-b-0 after:content-[''] after:absolute after:left-1/2 after:-translate-x-1/2 after:bottom-0 after:h-px after:w-[300px] after:bg-[#b7e6f2]/75 dark:after:bg-[#9ad7e6]/60"
  const isCurrentSubtitle = !!item && isSubtitleLine(item, ctx)
  const isCurrentSpecial =
    !!item && (isSpecialStyledLine(item) || (ctx?.isFirstItem && isForTimeLine(item)))
  if (nextItem && isSpecialStyledLine(nextItem)) return `${beforeNotePad} border-b-0`
  if (isCurrentSubtitle) {
    if (ctx?.isFirstItem && ctx.compactFirstItemTopSpacing) {
      return `${subtitlePadCompactFirst} border-b-0`
    }
    return `${subtitlePad} border-b-0`
  }
  if (ctx?.isFirstItem && isCurrentSpecial) {
    return `${notePadFirst} border-b-0`
  }
  if (isCurrentSpecial) return `${notePad} border-b-0`
  if (ctx?.isFirstItem && ctx.compactFirstItemTopSpacing) {
    return index + 1 >= total ? `${basePadCompactFirst} border-b-0` : `${basePadCompactFirst} ${b}`
  }
  if (ctx?.isFirstItem) {
    return index + 1 >= total ? `${basePadFirst} border-b-0` : `${basePadFirst} ${b}`
  }
  return index + 1 >= total ? `${basePad} border-b-0` : `${basePad} ${b}`
}

/** Parte la lista en columnas de forma lineal (col1 completa, luego col2…), sin zigzag. */
function splitIntoColumns<T>(items: T[], nCols: 2 | 3): T[][] {
  const cols: T[][] = []
  let offset = 0
  for (let c = 0; c < nCols; c++) {
    const remainingCols = nCols - c
    const remainingItems = items.length - offset
    const size = Math.ceil(remainingItems / remainingCols)
    cols.push(items.slice(offset, offset + size))
    offset += size
  }
  return cols
}

const HYROX_ENDURANCE_TITLE_REGEX = /^endurance:\s*hyrox\s+workout\b/i

function findHyroxEnduranceTitle(...texts: string[]): string | null {
  for (const text of texts) {
    for (const line of text.split('\n')) {
      const trimmed = line.trim()
      if (HYROX_ENDURANCE_TITLE_REGEX.test(trimmed)) return trimmed
    }
  }
  return null
}

function resolveMetconPhaseLabel(
  texts: string[],
  index: number,
  metconCount: number
): string {
  const hyroxTitle = findHyroxEnduranceTitle(...texts)
  if (hyroxTitle) return hyroxTitle
  return metconCount <= 1 ? 'METCON' : `METCON ${index + 1}`
}

function isMetconPhaseLabel(label: string): boolean {
  const trimmed = label.trim()
  return (
    trimmed.toUpperCase().startsWith('METCON') || HYROX_ENDURANCE_TITLE_REGEX.test(trimmed)
  )
}

/** Parámetros del WOD (no ejercicios): For time, Buy in, Rounds, EMOM, Partner, Cash out, etc. */
function isMetconIndicationLine(item: string): boolean {
  const t = item.trim()
  if (!t) return false
  if (/^endurance\s*:/i.test(t)) return false
  if (/^for\s*time\b/i.test(t)) return true
  if (/^buy\s*in\b/i.test(t)) return true
  if (/^cash\s*out\b/i.test(t)) return true
  if (PARTNER_WOD_REGEX.test(t)) return true
  if (/^emom\b/i.test(t)) return true
  if (/^intervalos\b/i.test(t)) return true
  if (/^time\s*cap\b/i.test(t)) return true
  if (isRoundLine(t)) return true
  return false
}

function splitMetconIndicationsAndExercises(lines: string[]): {
  headerIndications: string[]
  exercises: string[]
  footerIndications: string[]
} {
  const items = lines.map((line) => line.trim()).filter(Boolean)
  const headerIndications: string[] = []
  let start = 0
  while (
    start < items.length &&
    isMetconIndicationLine(items[start]) &&
    !/^cash\s*out\b/i.test(items[start])
  ) {
    headerIndications.push(items[start])
    start++
  }
  const footerIndications: string[] = []
  let end = items.length - 1
  while (end >= start && isMetconIndicationLine(items[end])) {
    footerIndications.unshift(items[end])
    end--
  }
  return {
    headerIndications,
    exercises: items.slice(start, end + 1),
    footerIndications,
  }
}

function MetconIndicationLines({
  lines,
  className = '',
}: {
  lines: string[]
  className?: string
}) {
  const theme = useDashboardTheme()
  if (lines.length === 0) return null
  const keyCount = new Map<string, number>()
  return (
    <div className={`flex w-full flex-col items-center text-center ${className}`}>
      {lines.map((line) => {
        const occ = (keyCount.get(line) ?? 0) + 1
        keyCount.set(line, occ)
        return (
          <p
            key={`${line}-${occ}`}
            className={`m-0 font-bebas font-normal tracking-wide leading-tight ${theme.blockTitleText} text-[1.15em] sm:text-[1.35em] md:text-[1.85em] lg:text-[2.9em] py-0.5 sm:py-1`}
          >
            {renderStyledLineText(line, theme, { highlightTokens: true })}
          </p>
        )
      })}
    </div>
  )
}

function splitWarmupIntoTwoColumns(items: string[]): string[][] {
  if (items.length < 2) return [items]
  let splitIndex = -1

  for (let i = 0; i < items.length; i++) {
    if (!isRoundLine(items[i])) continue
    if (i === 0) continue
    splitIndex = i
    break
  }

  if (splitIndex <= 0 || splitIndex >= items.length) return [items]
  return [items.slice(0, splitIndex), items.slice(splitIndex)]
}


/**
 * Mapa de puntos donde se decide la tipografía por línea (y tokens #00FFFF / énfasis).
 *
 * Pipeline unificado: `getLineTextClasses` + `exerciseGridItemBottomBorderClasses` + `renderStyledLineText`.
 * - `ExerciseColumnItems`: listas en columnas (grid 2/3 cols y warmup en dos columnas).
 * - `ExerciseMultiColumnGrid`: modo `single`; modo `twoCol` (lista móvil + columnas desktop);
 *   modo `threeCol` (lista móvil + 2 cols md + 3 cols xl).
 * - `SectionSlide`: METCON con chunks agrupados (`chunk.map` → `<li>`); si no hay grupos,
 *   delega en `ExerciseMultiColumnGrid`; warmup/accesorios/strength vía `ExerciseMultiColumnGrid` / `ExerciseColumnItems`.
 * - `DualSectionSlide`: `<ul>` crossfit y funcional (`crossfitItems` / `functionalItems`).
 *
 * Fuera de ese pipeline (cabeceras fijas, no pasan por getLineTextClasses):
 * - `SectionSlide`: primera línea cuando no es METCON; METCON endurance (`firstLine`, `restLines[0]`);
 *   títulos de bloque (`Crossfit`, `Sollte funcional`, `Endurance`, `block.title`); párrafo solo con `firstLine` si no hay más líneas.
 * - `DualSectionSlide`: textos estáticos "Crossfit" / "Funcional" sobre las listas.
 *   En METCON el título Crossfit queda oculto hasta que se muestra también el entreno funcional.
 */
type LineTextContext = {
  isFirstItem?: boolean
}

function isSubtitleLine(item: string, ctx?: LineTextContext): boolean {
  if (ctx?.isFirstItem && isForTimeLine(item)) return true
  if (ctx?.isFirstItem && isRpeLine(item)) return true
  return isRoundLine(item)
}

function getLineTextClasses(item: string, ctx: LineTextContext | undefined, theme: DashboardTheme): string {
  if (isSubtitleLine(item, ctx)) return theme.subtitleText
  if (isNoteLine(item)) return theme.noteText
  return theme.exerciseText
}

const LINE_HIGHLIGHT_TOKEN_REGEX =
  /\bRPE\s*\d+(?:\s*-\s*\d+)?\b|\d+(?:[.,]\d+)?%|(?<![A-Za-z])\d+(?:[xX:/+-]\d+)*(?:[%xX:/+-]|:)?(?:["”])?(?![A-Za-z])/gi

/**
 * Parte la línea tras "+ " solo si va seguido de un dígito y el "+" está fuera de paréntesis
 * (p. ej. "5 pull + 5 Muscle"; no "medball + disco"; no "(1 clean + 1 jerk)" dentro del complejo).
 */
function splitExerciseLineAtPlusNumberOutsideParens(line: string): string[] {
  const segments: string[] = []
  let chunkStart = 0
  let depth = 0
  for (let i = 0; i < line.length; i++) {
    const c = line[i]
    if (c === '(') depth++
    else if (c === ')') depth = Math.max(0, depth - 1)

    if (
      depth === 0 &&
      c === '+' &&
      line[i + 1] === ' ' &&
      line[i + 2] !== undefined &&
      /\d/.test(line[i + 2])
    ) {
      const splitAfter = i + 2
      segments.push(line.slice(chunkStart, splitAfter))
      chunkStart = splitAfter
      i = splitAfter - 1
      continue
    }

    // Si aparece un porcentaje en mitad de la línea, lo pasamos al siguiente renglón.
    // Ejemplo: "... Split jerk) 60% Rm ..." -> salto antes de "60%".
    if (
      depth === 0 &&
      i > chunkStart &&
      /\d/.test(c) &&
      line[i - 1] === ' ' &&
      /^\d+(?:[.,]\d+)?%(?=\s)/.test(line.slice(i))
    ) {
      segments.push(line.slice(chunkStart, i))
      chunkStart = i
    }
  }
  segments.push(line.slice(chunkStart))
  return segments
}

function renderLineHighlightTokens(line: string, theme: DashboardTheme): React.ReactNode {
  const parts: React.ReactNode[] = []
  let cursor = 0

  for (const match of line.matchAll(LINE_HIGHLIGHT_TOKEN_REGEX)) {
    const token = match[0]
    const start = match.index ?? -1
    if (start < 0) continue

    if (start > cursor) {
      parts.push(line.slice(cursor, start))
    }

    const before = line.slice(0, start)
    const after = line.slice(start + token.length)
    const isRoundOrTimeCapToken =
      /^\s*(?:rounds?|rondas?|rnds?)\b/i.test(after) ||
      /(?:rounds?|rondas?)\s*:?\s*$/i.test(before) ||
      /(?:time\s*cap|tc|cap)\s*:?\s*$/i.test(before)
    const isEmphasisToken = /^RPE\s*\d+(?:\s*-\s*\d+)?$/i.test(token) || /%$/.test(token)
    const tokenColor = isRoundOrTimeCapToken
      ? '#22E568'
      : isEmphasisToken
        ? theme.emphasisToken
        : theme.highlightToken
    parts.push(
      <span
        key={`token-${start}`}
        className="font-bebas font-normal tracking-wide"
        style={{ color: tokenColor }}
      >
        {theme.slashToken
          ? token.split(/(\/)/).map((part, idx) =>
              part === '/' ? (
                <span
                  key={`slash-${idx}`}
                  style={{ color: theme.slashToken, textShadow: `0 0 6px ${theme.slashToken}, 0 0 12px #000` }}
                >
                  /
                </span>
              ) : (
                part
              )
            )
          : token}
      </span>
    )

    cursor = start + token.length
  }

  if (cursor < line.length) {
    parts.push(line.slice(cursor))
  }

  return <>{parts.length > 0 ? parts : line}</>
}

function renderStyledLineText(
  line: string,
  theme: DashboardTheme,
  opts?: {
    highlightTokens?: boolean
  }
): React.ReactNode {
  const segments = splitExerciseLineAtPlusNumberOutsideParens(line)
  if (segments.length <= 1) {
    return opts?.highlightTokens === false ? line : renderLineHighlightTokens(line, theme)
  }
  let segmentStart = 0
  let isFirstSegment = true
  return (
    <>
      {segments.map((seg) => {
        const key = `${segmentStart}:${seg.length}:${line.length}`
        segmentStart += seg.length
        const showBreak = !isFirstSegment
        isFirstSegment = false
        return (
          <Fragment key={key}>
            {showBreak ? <br /> : null}
            {opts?.highlightTokens === false ? seg : renderLineHighlightTokens(seg, theme)}
          </Fragment>
        )
      })}
    </>
  )
}

const COL_BORDER_MD =
  'md:border-l md:border-l-[#9ca3b0] md:dark:border-l-[#3a424c] md:pl-3 ' +
  'md:shadow-[inset_2px_0_0_0_rgba(15,23,42,0.11),inset_1px_0_0_0_rgba(255,255,255,0.48)] ' +
  'md:dark:shadow-[inset_2px_0_0_0_rgba(0,0,0,0.65),inset_1px_0_0_0_rgba(255,255,255,0.06)]'
const COL_BORDER_XL =
  'xl:border-l xl:border-l-[#9ca3b0] xl:dark:border-l-[#3a424c] xl:pl-3 ' +
  'xl:shadow-[inset_2px_0_0_0_rgba(15,23,42,0.11),inset_1px_0_0_0_rgba(255,255,255,0.48)] ' +
  'xl:dark:shadow-[inset_2px_0_0_0_rgba(0,0,0,0.65),inset_1px_0_0_0_rgba(255,255,255,0.06)]'
const COL_BORDER_SM =
  'sm:border-l sm:border-l-[#9ca3b0] sm:dark:border-l-[#3a424c] sm:pl-3 ' +
  'sm:shadow-[inset_2px_0_0_0_rgba(15,23,42,0.11),inset_1px_0_0_0_rgba(255,255,255,0.48)] ' +
  'sm:dark:shadow-[inset_2px_0_0_0_rgba(0,0,0,0.65),inset_1px_0_0_0_rgba(255,255,255,0.06)]'

function ExerciseColumnItems({
  items,
  lineHeight,
  extraLiClass,
  compactFirstItemTopSpacing,
}: {
  items: string[]
  lineHeight: number
  extraLiClass?: (item: string) => string
  compactFirstItemTopSpacing?: boolean
}) {
  const theme = useDashboardTheme()
  const keyCount = new Map<string, number>()
  return (
    <ul className="list-none p-0 m-0 flex flex-col">
      {items.map((item, i) => {
        const occ = (keyCount.get(item) ?? 0) + 1
        keyCount.set(item, occ)
        return (
          <li
            key={`${item}-${occ}`}
            className={`${getLineTextClasses(item, { isFirstItem: i === 0 }, theme)} ${exerciseGridItemBottomBorderClasses(i, items.length, item, items[i + 1], { isFirstItem: i === 0, compactFirstItemTopSpacing })} ${extraLiClass?.(item) ?? ''}`}
            style={{ lineHeight }}
          >
            {renderStyledLineText(item, theme, {
              highlightTokens: !isSubtitleLine(item, { isFirstItem: i === 0 }),
            })}
          </li>
        )
      })}
    </ul>
  )
}

function ExerciseMultiColumnGrid({
  items,
  layout,
  lineHeight,
  extraLiClass,
  compactFirstItemTopSpacing,
}: {
  items: string[]
  layout: ExerciseGridLayout
  lineHeight: number
  extraLiClass?: (item: string) => string
  compactFirstItemTopSpacing?: boolean
}) {
  const theme = useDashboardTheme()
  const gapRow = 'mt-2 sm:mt-3 md:mt-4'

  if (layout === 'single') {
    const keyCount = new Map<string, number>()
    return (
      <ul className={`list-none m-0 grid grid-cols-1 gap-y-0 p-0 ${gapRow}`}>
        {items.map((item, i) => {
          const occ = (keyCount.get(item) ?? 0) + 1
          keyCount.set(item, occ)
          return (
            <li
              key={`${item}-${occ}`}
              className={`${getLineTextClasses(item, { isFirstItem: i === 0 }, theme)} text-center ${exerciseGridItemBottomBorderClasses(i, items.length, item, items[i + 1], { isFirstItem: i === 0, compactFirstItemTopSpacing })} ${extraLiClass?.(item) ?? ''}`}
              style={{ lineHeight }}
            >
              {renderStyledLineText(item, theme, {
                highlightTokens: !isSubtitleLine(item, { isFirstItem: i === 0 }),
              })}
            </li>
          )
        })}
      </ul>
    )
  }

  const chipper =
    theme === NEW_YEARS_EVE_METCON_THEME && layout === 'twoCol'
      ? splitChipperAtSquatClean(items)
      : null
  if (chipper) {
    const renderSide = (sideItems: string[]) => (
      <div className="min-w-0 flex-1 lg:text-[0.86em]">
        <ExerciseColumnItems
          items={sideItems}
          lineHeight={lineHeight}
          extraLiClass={extraLiClass}
          compactFirstItemTopSpacing={compactFirstItemTopSpacing}
        />
      </div>
    )
    const [, reps, name] = chipper.pivot.match(/^([\d/\s]*)(.*)$/) ?? ['', '', chipper.pivot]
    return (
      <div
        className={`flex flex-col gap-x-4 gap-y-2 md:flex-row md:items-stretch lg:gap-x-6 ${gapRow}`}
        style={{ textShadow: theme.textShadow }}
      >
        {renderSide(chipper.out)}
        <div
          className={`flex shrink-0 flex-col justify-center text-center md:border-x md:border-[#3a424c] md:px-4 lg:px-6 ${theme.exerciseText}`}
          style={{ lineHeight }}
        >
          {reps.trim() && <span>{renderStyledLineText(reps.trim(), theme)}</span>}
          <span className="font-bold">{renderStyledLineText(name, theme)}</span>
        </div>
        {renderSide(chipper.back)}
      </div>
    )
  }

  const col2 = splitIntoColumns(items, 2)

  if (layout === 'twoCol') {
    const mobileKeyCount = new Map<string, number>()
    return (
      <>
        <ul className={`list-none m-0 flex flex-col p-0 md:hidden ${gapRow}`}>
          {items.map((item, i) => {
            const occ = (mobileKeyCount.get(item) ?? 0) + 1
            mobileKeyCount.set(item, occ)
            return (
              <li
                key={`${item}-${occ}`}
                className={`${getLineTextClasses(item, { isFirstItem: i === 0 }, theme)} ${exerciseGridItemBottomBorderClasses(i, items.length, item, items[i + 1], { isFirstItem: i === 0, compactFirstItemTopSpacing })} ${extraLiClass?.(item) ?? ''}`}
                style={{ lineHeight }}
              >
                {renderStyledLineText(item, theme, {
                  highlightTokens: !isSubtitleLine(item, { isFirstItem: i === 0 }),
                })}
              </li>
            )
          })}
        </ul>
        <div
          className={`hidden md:flex md:flex-row md:items-stretch gap-x-6 lg:gap-x-10 ${gapRow}`}
        >
          <div className="min-w-0 flex-1">
            <ExerciseColumnItems
              items={col2[0]}
              lineHeight={lineHeight}
              extraLiClass={extraLiClass}
              compactFirstItemTopSpacing={compactFirstItemTopSpacing}
            />
          </div>
          <div className={`min-w-0 flex-1 ${COL_BORDER_MD}`}>
            <ExerciseColumnItems
              items={col2[1]}
              lineHeight={lineHeight}
              extraLiClass={extraLiClass}
              compactFirstItemTopSpacing={compactFirstItemTopSpacing}
            />
          </div>
        </div>
      </>
    )
  }

  const col3 = splitIntoColumns(items, 3)
  const mobileKeyCount = new Map<string, number>()
  return (
    <>
      <ul className={`list-none m-0 flex flex-col p-0 md:hidden ${gapRow}`}>
        {items.map((item, i) => {
          const occ = (mobileKeyCount.get(item) ?? 0) + 1
          mobileKeyCount.set(item, occ)
          return (
            <li
              key={`${item}-${occ}`}
              className={`${getLineTextClasses(item, { isFirstItem: i === 0 }, theme)} ${exerciseGridItemBottomBorderClasses(i, items.length, item, items[i + 1], { isFirstItem: i === 0, compactFirstItemTopSpacing })} ${extraLiClass?.(item) ?? ''}`}
              style={{ lineHeight }}
            >
              {renderStyledLineText(item, theme, {
                highlightTokens: !isSubtitleLine(item, { isFirstItem: i === 0 }),
              })}
            </li>
          )
        })}
      </ul>
      <div
        className={`hidden md:flex xl:hidden md:flex-row md:items-stretch gap-x-3 sm:gap-x-4 md:gap-x-6 ${gapRow}`}
      >
        <div className="min-w-0 flex-1">
          <ExerciseColumnItems
            items={col2[0]}
            lineHeight={lineHeight}
            extraLiClass={extraLiClass}
            compactFirstItemTopSpacing={compactFirstItemTopSpacing}
          />
        </div>
        <div className={`min-w-0 flex-1 ${COL_BORDER_MD}`}>
          <ExerciseColumnItems
            items={col2[1]}
            lineHeight={lineHeight}
            extraLiClass={extraLiClass}
            compactFirstItemTopSpacing={compactFirstItemTopSpacing}
          />
        </div>
      </div>
      <div
        className={`hidden xl:flex xl:flex-row xl:items-stretch gap-x-3 sm:gap-x-4 md:gap-x-6 ${gapRow}`}
      >
        {col3.map((col, ci) => (
          <div
            key={`${col.join('|')}-${col.length}`}
            className={`min-w-0 flex-1 ${ci > 0 ? COL_BORDER_XL : ''}`}
          >
            <ExerciseColumnItems
              items={col}
              lineHeight={lineHeight}
              extraLiClass={extraLiClass}
              compactFirstItemTopSpacing={compactFirstItemTopSpacing}
            />
          </div>
        ))}
      </div>
    </>
  )
}

const LINE_HEIGHT_MIN = 1
const LINE_HEIGHT_MAX = 2
const LINE_HEIGHT_STEP = 0.1
const LINE_HEIGHT_DEFAULT = 1.2
const STORAGE_KEY_LINE_HEIGHT = 'dashboard-line-height'

const CARD_SCALE_MIN = 0.5
const CARD_SCALE_MAX = 2
const CARD_SCALE_STEP = 0.05
const CARD_SCALE_DEFAULT = 1
const STORAGE_KEY_CARD_SCALE = 'dashboard-card-scale'

const FONT_SIZE_MIN = 0.75
const FONT_SIZE_MAX = 1.5
const FONT_SIZE_STEP = 0.125
const FONT_SIZE_DEFAULT = 1
const STORAGE_KEY_FONT_SIZE = 'dashboard-font-size'

const STORAGE_KEY_DENSE_LINE_HEIGHT = 'dashboard-dense-line-height'
const STORAGE_KEY_DENSE_CARD_SCALE = 'dashboard-dense-card-scale'
const STORAGE_KEY_DENSE_FONT_SIZE = 'dashboard-dense-font-size'

const STORAGE_KEY_DISPLAY_MODE = 'dashboard-display-mode'

type DashboardDisplayMode = 'tv' | 'control'

/** Tarjetas de contenido (WOD): volumen con gradiente de luz + sombras en capas (especialmente visibles en TV / oscuro). */
const dashboardSectionCardClassName =
  'rounded-xl sm:rounded-2xl border border-gray-400/30 ' +
  'bg-gradient-to-br from-[#4a4a4a] via-[#383838] to-[#262626] ' +
  'shadow-[inset_0_2px_0_0_rgba(255,255,255,0.16),inset_0_-6px_14px_rgba(0,0,0,0.42),0_6px_12px_-2px_rgba(0,0,0,0.55),0_16px_36px_-8px_rgba(0,0,0,0.62),0_32px_64px_-16px_rgba(0,0,0,0.5)]'

const dashboardControlMainCardClassName = dashboardSectionCardClassName.replace(
  'rounded-xl sm:rounded-2xl',
  'rounded-2xl'
)

/** Paneles flotantes del modo control: relieve acorde a las tarjetas de sección. */
const dashboardControlPanel3dClassName =
  'rounded-xl border border-gray-400/30 ' +
  'bg-gradient-to-br from-[#454545] via-[#3a3a3a] to-[#2c2c2c] ' +
  'shadow-[inset_0_2px_0_0_rgba(255,255,255,0.12),inset_0_-4px_10px_rgba(0,0,0,0.35),0_6px_14px_-2px_rgba(0,0,0,0.5),0_18px_40px_-10px_rgba(0,0,0,0.48)]'

const dashboardControlPanel3dBlueClassName =
  'rounded-xl border border-blue-800/90 ' +
  'bg-gradient-to-br from-[#404858] via-[#353d4d] to-[#2a3140] ' +
  'shadow-[inset_0_2px_0_0_rgba(255,255,255,0.11),inset_0_-4px_10px_rgba(0,0,0,0.38),0_6px_14px_-2px_rgba(0,0,0,0.52),0_18px_40px_-10px_rgba(0,0,0,0.5)]'

function nearlyEqualSessionNumber(a: number, b: number): boolean {
  return Math.abs(a - b) < 1e-6
}

function clamp(n: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, n))
}

function getCardWidthPercent(opts: {
  cardScale: number
  lineHeight: number
  fontSizeScale: number
  dual?: boolean
}): number {
  const { lineHeight, fontSizeScale, dual = false } = opts
  // El ajuste de ancho depende del contenido tipográfico.
  const fitFactor = Math.max(fontSizeScale, lineHeight / LINE_HEIGHT_DEFAULT)
  const base = dual ? 102 : 96
  const computed = base / Math.max(0.6, fitFactor)
  return clamp(computed, dual ? 72 : 58, dual ? 100 : 98)
}

function SectionSlide({
  label,
  lines,
  lineHeight = LINE_HEIGHT_DEFAULT,
  fontSize = FONT_SIZE_DEFAULT,
  className = '',
  hideVerticalLabel = false,
}: {
  label: string
  lines: string[]
  lineHeight?: number
  fontSize?: number
  className?: string
  /** Cuando hay dos columnas, el título va en {@link DualColumnSectionHeader} y no en la franja. */
  hideVerticalLabel?: boolean
}) {
  const theme = useDashboardTheme()
  const rawItems = lines
    .filter((line) => line.trim())
    .map((line) => line.trim().replace(/^[•-]\s*/, ''))
  if (rawItems.length === 0) return null
  const isMetcon = isMetconPhaseLabel(label)
  const items = rawItems
  const effectiveItems = items
  const firstLine = effectiveItems[0]
  const restLines = effectiveItems.slice(1)
  const isWarmup = label.toUpperCase().startsWith('WARM')
  const isAccesorios = label.toUpperCase().startsWith('ACCESORIOS')
  const isFuerza = label === 'STRENGTH'
  const blocks = buildBlocks(restLines)
  const hasEnduranceKeyword = effectiveItems.some((line) => /\bEndurance\b/i.test(line))
  const hasEnduranceKeywordInMetcon =
    isMetcon && effectiveItems.some((line) => /\bEndurance\b/i.test(line))
  const isEnduranceSection =
    isMetcon &&
    (/\bEndurance\b/i.test(firstLine) ||
      (blocks.length === 1 && blocks[0].title === BLOCK_TITLE_ENDURANCE))
  const hideEnduranceTitleBecauseHeader =
    hideVerticalLabel &&
    isEnduranceSection &&
    firstLine.trim().toLowerCase() === label.trim().toLowerCase()
  const shouldFlattenSingleTrackMetcon =
    isMetcon && !hasEnduranceKeywordInMetcon && blocks.length === 1 && blocks[0]?.title == null
  const headerToContentSpacingClass = hideVerticalLabel
    ? ''
    : isWarmup
      ? 'mt-0.5 sm:mt-1 md:mt-1.5'
      : 'mt-1 sm:mt-1.5 md:mt-2'
  const contentPaddingClass = isWarmup
    ? 'px-4 pb-4 pt-0.5 sm:px-5 sm:pb-5 sm:pt-1 md:px-6 md:pb-6 md:pt-1.5 lg:px-8 lg:pb-8 lg:pt-2'
    : 'p-4 sm:p-5 md:p-6 lg:p-8'
  const accesoriosBlock = blocks.find((b) =>
    ACCESORIOS_SECTION_TITLE_REGEX.test((b.title ?? '').trim())
  )
  const shouldUseAccesoriosDualByTitle =
    isAccesorios &&
    !hasEnduranceKeyword &&
    /^(conditioning|core workout|endurance)\b/i.test(firstLine) &&
    !!accesoriosBlock
  const shouldFlattenAccesoriosSingleTrack = isAccesorios && !shouldUseAccesoriosDualByTitle
  const accesoriosInlineHeaderMatch = shouldFlattenAccesoriosSingleTrack
    ? (items[0]?.match(/^(skills|accesorios):\s*(.+)$/i) ?? null)
    : null
  const accesoriosInlineHeaderLine = accesoriosInlineHeaderMatch
    ? `${accesoriosInlineHeaderMatch[1][0].toUpperCase()}${accesoriosInlineHeaderMatch[1].slice(1).toLowerCase()}: ${accesoriosInlineHeaderMatch[2]}`
    : null
  const accesoriosSingleTrackLines = shouldFlattenAccesoriosSingleTrack
    ? items.filter((line, idx) => {
        if (idx === 0 && accesoriosInlineHeaderMatch) return false
        return !ACCESORIOS_SECTION_TITLE_REGEX.test(line.trim())
      })
    : []
  const conditioningLinesForAccesoriosDual = shouldUseAccesoriosDualByTitle
    ? blocks
        .filter((b) => !ACCESORIOS_SECTION_TITLE_REGEX.test((b.title ?? '').trim()))
        .flatMap((b) => b.lines)
    : []
  const accesoriosLinesForAccesoriosDual = shouldUseAccesoriosDualByTitle
    ? (accesoriosBlock?.lines ?? [])
    : []

  return (
    <div
      className={`flex flex-col overflow-hidden min-h-0 h-full ${hideVerticalLabel ? 'max-w-none mx-0' : `max-w-[96%] mx-auto ${isWarmup ? 'sm:max-w-4xl' : ''}`} ${className}`}
    >
      {!hideVerticalLabel && <DualColumnSectionHeader label={label} />}
      <div
        className={`flex-1 min-h-0 ${contentPaddingClass} overflow-y-auto [&::-webkit-scrollbar]:hidden flex flex-col ${headerToContentSpacingClass}`}
        style={{ fontSize: `${fontSize}rem`, scrollbarWidth: 'none', msOverflowStyle: 'none' }}
      >
        {restLines.length > 0 || (isMetcon && effectiveItems.length > 0) ? (
          <>
            {!isMetcon &&
              !shouldUseAccesoriosDualByTitle &&
              !shouldFlattenAccesoriosSingleTrack && (
                <p
                  className={`${isWarmup ? 'font-bebas font-normal tracking-wide' : 'font-semibold'} ${theme.blockTitleText} text-[1.125em] sm:text-[1.25em] md:text-[1.875em] lg:text-[3em] ${isWarmup || !hideVerticalLabel ? 'text-center' : ''} ${
                    isAccesorios
                      ? 'mb-0 leading-tight'
                      : isWarmup
                        ? 'mb-0 sm:mb-0.5 md:mb-1'
                        : 'mb-1 sm:mb-1.5 md:mb-2'
                  }`}
                >
                  {firstLine}
                </p>
              )}
            {isMetcon ? (
              <>
                {isEnduranceSection && !hideEnduranceTitleBecauseHeader && (
                  <p
                    className={`mb-1 sm:mb-1.5 md:mb-2 font-semibold ${theme.blockTitleText} text-[1.125em] sm:text-[1.25em] md:text-[1.875em] lg:text-[3em] ${hideVerticalLabel ? '' : 'text-center'}`}
                  >
                    {firstLine}
                  </p>
                )}
                {!isEnduranceSection &&
                  !shouldFlattenSingleTrackMetcon &&
                  blocks.map((block) => {
                    const isSollteBlock = block.title === 'Sollte funcional'
                    const isEnduranceBlock = block.title === BLOCK_TITLE_ENDURANCE
                    const titleLine =
                      isSollteBlock && block.lines.length > 0
                        ? block.lines[0]
                        : isEnduranceBlock && block.lines.length > 0
                          ? block.lines[0]
                          : firstLine
                    if (block.title === 'Crossfit' || block.title === null) {
                      return (
                        <div
                          key={`${block.title ?? 'Crossfit'}-${titleLine}`}
                          className="mb-1 sm:mb-1.5 md:mb-2"
                        >
                          <p
                            className={`font-semibold ${theme.blockTitleText} text-[1.125em] sm:text-[1.25em] md:text-[1.875em] lg:text-[3em] ${hideVerticalLabel ? '' : 'text-center'}`}
                          >
                            Crossfit
                          </p>
                        </div>
                      )
                    }
                    if (block.title === 'Sollte funcional') {
                      return (
                        <div
                          key={`${block.title ?? 'Sollte funcional'}-${titleLine}`}
                          className="mb-1 sm:mb-1.5 md:mb-2"
                        >
                          <p
                            className={`font-semibold ${theme.blockTitleText} text-[1.125em] sm:text-[1.25em] md:text-[1.875em] lg:text-[3em] ${hideVerticalLabel ? '' : 'text-center'}`}
                          >
                            Sollte funcional
                          </p>
                        </div>
                      )
                    }
                    if (isEnduranceBlock) {
                      return (
                        <div
                          key={`${block.title ?? BLOCK_TITLE_ENDURANCE}-${titleLine}`}
                          className="mb-1 sm:mb-1.5 md:mb-2"
                        >
                          <p
                            className={`font-semibold ${theme.blockTitleText} text-[1.125em] sm:text-[1.25em] md:text-[1.875em] lg:text-[3em] ${hideVerticalLabel ? '' : 'text-center'}`}
                          >
                            {titleLine}
                          </p>
                        </div>
                      )
                    }
                    if (block.title) {
                      return (
                        <p
                          key={`${block.title}-${block.lines.join('|')}`}
                          className={`font-semibold ${theme.blockTitleText} text-[1.125em] sm:text-[1.25em] md:text-[1.875em] lg:text-[3em] mb-1 sm:mb-2 ${hideVerticalLabel ? '' : 'text-center'}`}
                        >
                          {block.title}
                        </p>
                      )
                    }
                    return null
                  })}
                {(() => {
                  const sourceLines = isEnduranceSection
                    ? restLines
                    : shouldFlattenSingleTrackMetcon
                      ? effectiveItems
                      : [
                          ...(firstLine && isMetconIndicationLine(firstLine) ? [firstLine] : []),
                          ...blocks.flatMap((block) => {
                            const isSollteBlock = block.title === 'Sollte funcional'
                            const isEnduranceBlock = block.title === BLOCK_TITLE_ENDURANCE
                            if (isSollteBlock && block.lines.length > 0) return block.lines.slice(1)
                            if (isEnduranceBlock && block.lines.length > 0)
                              return block.lines.slice(1)
                            return block.lines
                          }),
                        ]
                  const { headerIndications, exercises, footerIndications } =
                    splitMetconIndicationsAndExercises(sourceLines)
                  const gridLayout = getExerciseGridLayout(exercises.length, {
                    isMetcon: true,
                    isEnduranceSection: isEnduranceSection || shouldFlattenSingleTrackMetcon,
                    isFuerza,
                    isWarmup: false,
                  })
                  return (
                    <>
                      <MetconIndicationLines
                        lines={headerIndications}
                        className="mb-1 sm:mb-1.5 md:mb-2"
                      />
                      {exercises.length > 0 && (
                        <ExerciseMultiColumnGrid
                          items={exercises}
                          layout={gridLayout}
                          lineHeight={lineHeight}
                          extraLiClass={
                            isEnduranceSection || shouldFlattenSingleTrackMetcon
                              ? () => 'text-center'
                              : undefined
                          }
                        />
                      )}
                      <MetconIndicationLines
                        lines={footerIndications}
                        className="mt-2 sm:mt-3 md:mt-4"
                      />
                    </>
                  )
                })()}
              </>
            ) : shouldFlattenAccesoriosSingleTrack ? (
              <>
                {accesoriosInlineHeaderLine && (
                  <p
                    className={`font-semibold ${theme.blockTitleText} text-[1.125em] sm:text-[1.25em] md:text-[1.875em] lg:text-[3em] mb-0.5 sm:mb-1 md:mb-1.5 ${hideVerticalLabel ? '' : 'text-center'}`}
                  >
                    {accesoriosInlineHeaderLine}
                  </p>
                )}
                <ExerciseMultiColumnGrid
                  items={accesoriosSingleTrackLines}
                  layout="single"
                  lineHeight={lineHeight}
                  compactFirstItemTopSpacing
                />
              </>
            ) : shouldUseAccesoriosDualByTitle ? (
              <div className="mt-2 sm:mt-3 md:mt-4 grid grid-cols-1 md:grid-cols-2 gap-5 sm:gap-6 md:gap-8">
                <div className="min-w-0">
                  <p
                    className={`font-semibold ${theme.blockTitleText} text-[1.125em] sm:text-[1.25em] md:text-[1.875em] lg:text-[3em] mb-0 leading-tight ${hideVerticalLabel ? '' : 'text-center'}`}
                  >
                    {firstLine}
                  </p>
                  {conditioningLinesForAccesoriosDual.length > 0 && (
                    <ExerciseMultiColumnGrid
                      items={conditioningLinesForAccesoriosDual}
                      layout="single"
                      lineHeight={lineHeight}
                      compactFirstItemTopSpacing
                    />
                  )}
                </div>
                <div className="min-w-0">
                  <p
                    className={`font-semibold ${theme.blockTitleText} text-[1.125em] sm:text-[1.25em] md:text-[1.875em] lg:text-[3em] mb-0 leading-tight ${hideVerticalLabel ? '' : 'text-center'}`}
                  >
                    Accesorios
                  </p>
                  {accesoriosLinesForAccesoriosDual.length > 0 && (
                    <ExerciseMultiColumnGrid
                      items={accesoriosLinesForAccesoriosDual}
                      layout="single"
                      lineHeight={lineHeight}
                      compactFirstItemTopSpacing
                    />
                  )}
                </div>
              </div>
            ) : (
              blocks.map((block, bi) => {
                const listLines = block.lines
                const hasSubtitleFirstListItem =
                  listLines.length > 0 && isSubtitleLine(listLines[0], { isFirstItem: true })
                const warmupColumns = isWarmup ? splitWarmupIntoTwoColumns(listLines) : [listLines]
                const listGridLayout = getExerciseGridLayout(listLines.length, {
                  isEnduranceSection: false,
                  isFuerza,
                  isWarmup,
                })
                return (
                  <div
                    key={`${block.title ?? 'block'}-${listLines.join('|')}`}
                    className={
                      bi > 0
                        ? isAccesorios
                          ? 'mt-1 sm:mt-1.5 md:mt-2'
                          : 'mt-2 sm:mt-3 md:mt-4'
                        : ''
                    }
                  >
                    {block.title && (
                      <p
                        className={`font-semibold ${theme.blockTitleText} text-[1.125em] sm:text-[1.25em] md:text-[1.875em] lg:text-[3em] ${isWarmup ? 'text-center' : ''} ${
                          isAccesorios
                            ? 'mb-0 leading-tight'
                            : hasSubtitleFirstListItem
                              ? 'mb-0 leading-tight'
                              : 'mb-1 sm:mb-2'
                        }`}
                      >
                        {block.title}
                      </p>
                    )}
                    {listLines.length > 0 &&
                      (warmupColumns.length > 1 ? (
                        <>
                          <div className="sm:hidden">
                            <ExerciseMultiColumnGrid
                              items={listLines}
                              layout="single"
                              lineHeight={lineHeight}
                              compactFirstItemTopSpacing={isAccesorios}
                              extraLiClass={isWarmup ? () => 'text-center' : undefined}
                            />
                          </div>
                          <div className="hidden sm:grid sm:grid-cols-2 sm:gap-x-6 mt-2 sm:mt-3 md:mt-4">
                            {warmupColumns.map((columnItems, colIdx) => (
                              <div
                                key={`${block.title ?? 'warmup'}-${columnItems[0] ?? 'empty'}-${columnItems.length}`}
                                className={colIdx > 0 ? COL_BORDER_SM : ''}
                              >
                                <ExerciseColumnItems
                                  items={columnItems}
                                  lineHeight={lineHeight}
                                  compactFirstItemTopSpacing={isAccesorios}
                                  extraLiClass={isWarmup ? () => 'text-center' : undefined}
                                />
                              </div>
                            ))}
                          </div>
                        </>
                      ) : (
                        <ExerciseMultiColumnGrid
                          items={listLines}
                          layout={listGridLayout}
                          lineHeight={lineHeight}
                          compactFirstItemTopSpacing={isAccesorios}
                          extraLiClass={isWarmup ? () => 'text-center' : undefined}
                        />
                      ))}
                  </div>
                )
              })
            )}
          </>
        ) : (
          <p
            className={`${theme.blockTitleText} text-[1.125em] sm:text-[1.25em] md:text-[1.875em] lg:text-[3em] ${isWarmup || !hideVerticalLabel ? 'text-center' : ''}`}
          >
            {firstLine}
          </p>
        )}
      </div>
    </div>
  )
}

function DualSectionSlide({
  label,
  crossfitLines,
  functionalLines,
  lineHeight = LINE_HEIGHT_DEFAULT,
  fontSize = FONT_SIZE_DEFAULT,
  className = '',
  hideSectionHeader = false,
  collapsibleFunctional = false,
  showFunctional = false,
}: {
  label: string
  crossfitLines: string[]
  functionalLines: string[]
  lineHeight?: number
  fontSize?: number
  className?: string
  /** Cuando el título de fase vive en el header fijo de TV. */
  hideSectionHeader?: boolean
  /** METCON: solo Crossfit hasta que se pide ver el entreno funcional. */
  collapsibleFunctional?: boolean
  /** Controlado desde el botón flotante del dashboard. */
  showFunctional?: boolean
}) {
  const theme = useDashboardTheme()
  const dualColumnFontSize = clamp(fontSize * 1.14, 0.9, 1.45)
  const rawCrossfitItems = crossfitLines
    .filter((line) => line.trim())
    .map((line) => line.trim().replace(/^[•-]\s*/, ''))
  const rawFunctionalItems = functionalLines
    .filter((line) => line.trim())
    .map((line) => line.trim().replace(/^[•-]\s*/, ''))
  const partnerWodLine =
    rawCrossfitItems.find((line) => PARTNER_WOD_REGEX.test(line)) ??
    rawFunctionalItems.find((line) => PARTNER_WOD_REGEX.test(line)) ??
    null
  const crossfitWithoutPartner = removeFirstMatchingLine(rawCrossfitItems, (line) =>
    PARTNER_WOD_REGEX.test(line)
  )
  const functionalWithoutPartner = removeFirstMatchingLine(rawFunctionalItems, (line) =>
    PARTNER_WOD_REGEX.test(line)
  )
  const crossfitSplit = splitMetconIndicationsAndExercises(crossfitWithoutPartner)
  const functionalSplit = splitMetconIndicationsAndExercises(functionalWithoutPartner)

  if (
    crossfitSplit.exercises.length === 0 &&
    crossfitSplit.headerIndications.length === 0 &&
    crossfitSplit.footerIndications.length === 0 &&
    functionalSplit.exercises.length === 0 &&
    functionalSplit.headerIndications.length === 0 &&
    functionalSplit.footerIndications.length === 0 &&
    !partnerWodLine
  ) {
    return null
  }

  const functionalHasContent =
    functionalSplit.exercises.length > 0 ||
    functionalSplit.headerIndications.length > 0 ||
    functionalSplit.footerIndications.length > 0
  const canToggleFunctional = collapsibleFunctional && functionalHasContent
  const showFunctionalTrack = canToggleFunctional ? showFunctional : true
  const showTrackTitles = canToggleFunctional ? showFunctional : true
  const soloCrossfitTrack = canToggleFunctional && !showFunctional

  const renderDualTrack = (
    trackTitle: string,
    split: ReturnType<typeof splitMetconIndicationsAndExercises>,
    showTitle: boolean
  ) => {
    const keyCount = new Map<string, number>()
    const hasContent =
      split.headerIndications.length > 0 ||
      split.exercises.length > 0 ||
      split.footerIndications.length > 0
    if (!hasContent) return null
    return (
      <div className="flex min-h-0 min-w-0 flex-1 self-stretch overflow-hidden">
        <div
          className="flex min-h-0 flex-1 flex-col justify-start p-3 sm:p-4 md:p-5 lg:p-6"
          style={{ fontSize: `${dualColumnFontSize}rem` }}
        >
          {showTitle && (
            <p
              className={`text-center font-semibold ${theme.blockTitleText} text-[1.125em] sm:text-[1.25em] md:text-[1.875em] lg:text-[3em] ${
                split.headerIndications.length > 0 ? 'mb-0 leading-tight' : 'mb-1 sm:mb-1.5 md:mb-2'
              }`}
            >
              {trackTitle}
            </p>
          )}
          <MetconIndicationLines
            lines={split.headerIndications}
            className="mb-1 sm:mb-1.5 md:mb-2"
          />
          {split.exercises.length > 0 &&
            (soloCrossfitTrack &&
            getExerciseGridLayout(split.exercises.length, { isMetcon: true }) === 'twoCol' ? (
              <ExerciseMultiColumnGrid
                items={split.exercises}
                layout="twoCol"
                lineHeight={lineHeight}
                extraLiClass={() => 'text-center'}
              />
            ) : (
              <ul className="list-none p-0 m-0 flex flex-col">
                {split.exercises.map((item, i) => {
                  const occ = (keyCount.get(item) ?? 0) + 1
                  keyCount.set(item, occ)
                  return (
                    <li
                      key={`${item}-${occ}`}
                      className={`${getLineTextClasses(item, { isFirstItem: i === 0 }, theme)} text-center ${exerciseGridItemBottomBorderClasses(i, split.exercises.length, item, split.exercises[i + 1], { isFirstItem: i === 0 })}`}
                      style={{ lineHeight: lineHeight }}
                    >
                      {renderStyledLineText(item, theme, {
                        highlightTokens: !isSubtitleLine(item, { isFirstItem: i === 0 }),
                      })}
                    </li>
                  )
                })}
              </ul>
            ))}
          <MetconIndicationLines
            lines={split.footerIndications}
            className="mt-2 sm:mt-3 md:mt-4"
          />
        </div>
      </div>
    )
  }

  return (
    <div
      className={`flex w-full max-w-none h-full min-h-0 flex-col gap-1 sm:gap-1.5 md:gap-2 ${className}`}
      style={{ textShadow: theme.textShadow }}
    >
      {!hideSectionHeader && <DualColumnSectionHeader label={label} />}
      {partnerWodLine && (
        <MetconIndicationLines lines={[partnerWodLine]} className="mb-0.5 sm:mb-1" />
      )}
      <div className="flex min-h-0 flex-1 items-stretch gap-1.5 sm:gap-2 md:gap-3">
        {renderDualTrack('Crossfit', crossfitSplit, showTrackTitles)}
        {showFunctionalTrack && renderDualTrack('Funcional', functionalSplit, showTrackTitles)}
      </div>
    </div>
  )
}

/** Vista especial 19/09/2026: 3 metcoms crossfit en columnas temáticas. */
const TRIPLE_THEME_METCOM_COLORS = [
  { theme: 'Amor', color: '#FD3574' },
  { theme: 'Amistad', color: '#37C37D' },
  { theme: 'Union', color: '#E4DBEB' },
] as const

type TripleCrossfitColumn = {
  themeTitle: string
  themeBase: string
  color: string
  lines: string[]
}

function isTripleMetconFormatLine(item: string): boolean {
  return isForTimeLine(item) || isRoundLine(item) || /\bamrap\b/i.test(item)
}

function isTripleRestBetweenWodsLine(line: string): boolean {
  return /^rest\s*3\s*min/i.test(line.trim())
}

/** Omite la línea de tema si ya se usó como título neón (p. ej. "Amor" / "Amor ❤️"). */
function shouldOmitTripleThemeLine(line: string, themeTitle: string, themeBase: string): boolean {
  if (isTripleRestBetweenWodsLine(line)) return true
  if (PARTNER_WOD_REGEX.test(line)) return true
  if (line === themeTitle) return true

  const lineKey = normalizeThemeKey(line)
  const titleKey = normalizeThemeKey(themeTitle)
  const baseKey = normalizeThemeKey(themeBase)

  if (lineKey === titleKey || lineKey === baseKey) return true
  if (
    lineKey.startsWith(baseKey) &&
    !/\d/.test(line) &&
    !isTripleMetconFormatLine(line)
  ) {
    return true
  }

  return false
}

function isTripleColumnSubtitleLine(item: string, index: number, items: string[]): boolean {
  const formatIndex = items.findIndex(isTripleMetconFormatLine)
  if (formatIndex >= 0 && index === formatIndex) return true
  return isSubtitleLine(item, { isFirstItem: index === 0 })
}

function normalizeThemeKey(value: string): string {
  return value
    .trim()
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
}

function matchTripleThemeConfig(firstLine: string, fallbackIndex: number) {
  const normalized = normalizeThemeKey(firstLine)
  const matched = TRIPLE_THEME_METCOM_COLORS.find((entry) =>
    normalized.startsWith(normalizeThemeKey(entry.theme))
  )
  return matched ?? TRIPLE_THEME_METCOM_COLORS[fallbackIndex]
}

function hasHeartEmoji(value: string): boolean {
  return /❤️|❤|♥️|♥/u.test(value)
}

function resolveTripleThemeDisplayTitle(
  firstLine: string,
  themeBase: string,
  themeMatchesFirstLine: boolean,
  lines: string[]
): string {
  if (themeBase === 'Amor') {
    const heartLine = lines.find(
      (line) =>
        normalizeThemeKey(line).startsWith('amor') && hasHeartEmoji(line)
    )
    if (heartLine) return heartLine.trim()
    if (themeMatchesFirstLine && hasHeartEmoji(firstLine)) return firstLine
    return 'Amor ❤️'
  }

  return themeMatchesFirstLine ? firstLine : themeBase
}

function isTripleThemeWodDate(_wodDate: unknown): boolean {
  // Layout del 19/09/2026 desactivado: la comparación de fecha (ISO en UTC
  // contra medianoche local) lo estaba mostrando también en otros días.
  return false
  // if (!wodDate) return false
  // const d = new Date(wodDate as string | number | Date)
  // if (Number.isNaN(d.getTime())) return false
  // d.setHours(0, 0, 0, 0)
  // const target = new Date(2026, 8, 19)
  // target.setHours(0, 0, 0, 0)
  // return d.getTime() === target.getTime()
}

function buildTripleCrossfitSection(
  metcoes: { description?: string; functionalDescription?: string }[]
): Extract<WodSection, { type: 'triple-crossfit' }> | null {
  const descriptions = metcoes
    .map((metcon) => (typeof metcon?.description === 'string' ? metcon.description.trim() : ''))
    .filter(Boolean)

  if (descriptions.length < 3) return null

  const columns: TripleCrossfitColumn[] = descriptions.slice(0, 3).map((desc, index) => {
    const lines = desc
      .split('\n')
      .map((line) => line.trim())
      .filter(Boolean)
    const firstLine = lines[0] ?? ''
    const themeConfig = matchTripleThemeConfig(firstLine, index)
    const themeMatchesFirstLine = normalizeThemeKey(firstLine).startsWith(
      normalizeThemeKey(themeConfig.theme)
    )

    const themeTitle = resolveTripleThemeDisplayTitle(
      firstLine,
      themeConfig.theme,
      themeMatchesFirstLine,
      lines
    )

    return {
      themeTitle,
      themeBase: themeConfig.theme,
      color: themeConfig.color,
      lines: themeMatchesFirstLine ? lines.slice(1) : lines,
    }
  })

  return { type: 'triple-crossfit', label: 'METCON', columns }
}

function TripleCrossfitSectionSlide({
  columns,
  lineHeight = LINE_HEIGHT_DEFAULT,
  fontSize = FONT_SIZE_DEFAULT,
  className = '',
}: {
  columns: TripleCrossfitColumn[]
  lineHeight?: number
  fontSize?: number
  className?: string
}) {
  const theme = useDashboardTheme()
  const columnFontSize = clamp(fontSize * 0.82, 0.65, 1.05)
  const showRestBetweenWodsMessage = columns.some((column) =>
    column.lines.some((line) => isTripleRestBetweenWodsLine(line))
  )

  return (
    <div
      className={`flex w-full max-w-none h-full min-h-0 flex-col gap-1 sm:gap-1.5 md:gap-2 ${className}`}
    >
      <div className="flex min-h-0 flex-1 items-stretch gap-1 sm:gap-1.5 md:gap-2">
        {columns.map((column) => {
          const items = column.lines
            .filter((line) => line.trim())
            .map((line) => line.trim().replace(/^[•-]\s*/, ''))
            .filter(
              (line) => !shouldOmitTripleThemeLine(line, column.themeTitle, column.themeBase)
            )
          const lineKeyCount = new Map<string, number>()
          const formatLineIndex = items.findIndex(isTripleMetconFormatLine)

          return (
            <div
              key={`${column.themeTitle}|${column.lines.join('|')}`}
              className="flex min-h-0 min-w-0 flex-1 self-stretch overflow-hidden"
            >
              <div
                className="flex min-h-0 flex-1 flex-col justify-start px-2 pb-2 pt-3 sm:px-3 sm:pb-3 sm:pt-4 md:px-4 md:pb-4 md:pt-5 lg:px-5 lg:pb-5 lg:pt-6"
                style={{ fontSize: `${columnFontSize}rem` }}
              >
                <NeonOutlineHeader
                  label={column.themeTitle}
                  color={column.color}
                  size="column"
                  uppercase={false}
                  className="px-1 pb-2 pt-1 leading-tight sm:px-2 sm:pb-3 sm:pt-1.5 md:pb-4 md:pt-2"
                />
                {items.length > 0 && (
                  <ul className="list-none p-0 m-0 flex flex-col">
                    {items.map((item, i) =>
                      (() => {
                        const isFormatLine = formatLineIndex >= 0 && i === formatLineIndex
                        const lineCtx = {
                          isFirstItem: i === 0,
                          compactFirstItemTopSpacing: isFormatLine || formatLineIndex === 0,
                        }
                        const isSubtitle = isTripleColumnSubtitleLine(item, i, items)
                        const occ = (lineKeyCount.get(item) ?? 0) + 1
                        lineKeyCount.set(item, occ)
                        return (
                          <li
                            key={`${item}-${occ}`}
                            className={`${isSubtitle ? theme.subtitleText : getLineTextClasses(item, lineCtx, theme)} text-center ${exerciseGridItemBottomBorderClasses(i, items.length, item, items[i + 1], lineCtx)}`}
                            style={{ lineHeight: lineHeight }}
                          >
                            {renderStyledLineText(item, theme, {
                              highlightTokens: !isSubtitle,
                            })}
                          </li>
                        )
                      })()
                    )}
                  </ul>
                )}
              </div>
            </div>
          )
        })}
      </div>
      {showRestBetweenWodsMessage && (
        <p
          className={`shrink-0 text-center font-bold ${theme.blockSecondaryText} text-lg sm:text-2xl md:text-4xl lg:text-5xl px-2 pb-2 pt-1 sm:pt-1.5 md:pt-2`}
          style={{ lineHeight }}
        >
          {renderStyledLineText('Descansa 3 minutos entre wods', theme)}
        </p>
      )}
    </div>
  )
}

type WodSection =
  | { type: 'header'; title: string; description: string }
  | { type: 'section'; label: string; lines: string[]; heading?: SectionHeading }
  | {
      type: 'dual-section'
      label: string
      crossfitLines: string[]
      functionalLines: string[]
      heading?: SectionHeading
    }
  | { type: 'triple-crossfit'; label: string; columns: TripleCrossfitColumn[] }

type CarouselSlideSection = Extract<
  WodSection,
  { type: 'section' | 'dual-section' | 'triple-crossfit' }
>

/**
 * Líneas efectivas en altura: solo para STRENGTH / METCON, a partir de aquí en TV se fijan interlineado, fuente y escala.
 * - Dual: máximo por columna.
 * - METCON en 2 columnas (11+ ejercicios): cuenta las filas verticales efectivas (cabecera + mitad de ejercicios + pie),
 *   de modo que un METCON bien repartido en 2 columnas conserve tamaño legible igual que Accesorios.
 * Warm up, accesorios, etc. no aplican umbral (siempre usan sliders).
 */
const DENSE_SECTION_LINE_THRESHOLD = 10
const DENSE_LINE_HEIGHT_DEFAULT = 1.1
const DENSE_FONT_SIZE_DEFAULT = 0.95
const DENSE_CARD_SCALE_DEFAULT = 0.82

function isTvDenseLayoutSection(slide: CarouselSlideSection): boolean {
  return slide.label === 'STRENGTH' || isMetconPhaseLabel(slide.label)
}

function countSectionLinesForDensity(
  slide: CarouselSlideSection,
  collapseFunctional = false
): number {
  if (slide.type === 'dual-section') {
    if (collapseFunctional && isMetconPhaseLabel(slide.label)) {
      const cleanLines = slide.crossfitLines
        .map((l) => l.trim().replace(/^[•-]\s*/, ''))
        .filter(Boolean)
      const { headerIndications, exercises, footerIndications } =
        splitMetconIndicationsAndExercises(cleanLines)
      if (exercises.length >= METCON_TWO_COL_MIN_EXERCISES) {
        return headerIndications.length + Math.ceil(exercises.length / 2) + footerIndications.length
      }
      return cleanLines.length
    }
    const cf = slide.crossfitLines.filter((l) => l.trim()).length
    const fn = slide.functionalLines.filter((l) => l.trim()).length
    return Math.max(cf, fn)
  }
  if (slide.type === 'triple-crossfit') {
    return Math.max(...slide.columns.map((col) => col.lines.filter((l) => l.trim()).length), 0)
  }
  const cleanLines = slide.lines
    .map((l) => l.trim().replace(/^[•-]\s*/, ''))
    .filter(Boolean)
  if (isMetconPhaseLabel(slide.label)) {
    const { headerIndications, exercises, footerIndications } =
      splitMetconIndicationsAndExercises(cleanLines)
    if (exercises.length >= METCON_TWO_COL_MIN_EXERCISES) {
      return headerIndications.length + Math.ceil(exercises.length / 2) + footerIndications.length
    }
  }
  return cleanLines.length
}

function resolveTvSlideDensityLayout(
  slide: CarouselSlideSection,
  userLineHeight: number,
  userFontSize: number,
  userCardScale: number,
  denseLineHeight: number,
  denseFontSize: number,
  denseCardScale: number,
  collapseFunctional = false
): { lineHeight: number; fontSize: number; cardScale: number } {
  if (
    !isTvDenseLayoutSection(slide) ||
    countSectionLinesForDensity(slide, collapseFunctional) < DENSE_SECTION_LINE_THRESHOLD
  ) {
    return {
      lineHeight: userLineHeight,
      fontSize: userFontSize,
      cardScale: userCardScale,
    }
  }
  return {
    lineHeight: denseLineHeight,
    fontSize: denseFontSize,
    cardScale: denseCardScale,
  }
}

function getSections(wod: WodDoc | undefined): WodSection[] {
  if (!wod) return []
  const title = wod.title || 'WOD'
  const description = wod.description || ''
  const warmup = wod.warmup || wod.warmUp || ''

  let strength = ''
  let functionalStrength = ''

  if (typeof wod.strength === 'string') {
    strength = wod.strength
    functionalStrength =
      typeof wod.functionalDescription === 'string' ? wod.functionalDescription : ''
  } else if (typeof wod.strength === 'object' && wod.strength !== null) {
    strength = typeof wod.strength.description === 'string' ? wod.strength.description : ''
    functionalStrength =
      typeof wod.strength.functionalDescription === 'string'
        ? wod.strength.functionalDescription
        : ''
  }

  const metcoes = wod.metcoes || wod.metcoms || []
  const additional = wod.additional || ''
  const sections: WodSection[] = []

  sections.push({ type: 'header', title, description })

  if (warmup.trim()) {
    sections.push({
      type: 'section',
      label: 'WARM UP',
      lines: warmup.split('\n').filter((l) => l.trim()),
    })
  }

  const hasBothStrength = strength.trim() && functionalStrength.trim()
  if (hasBothStrength) {
    sections.push({
      type: 'dual-section',
      label: 'STRENGTH',
      crossfitLines: strength.split('\n').filter((l) => l.trim()),
      functionalLines: functionalStrength.split('\n').filter((l) => l.trim()),
    })
  } else if (strength.trim()) {
    sections.push({
      type: 'section',
      label: 'STRENGTH',
      lines: strength.split('\n').filter((l) => l.trim()),
    })
  } else if (functionalStrength.trim()) {
    sections.push({
      type: 'section',
      label: 'STRENGTH',
      lines: functionalStrength.split('\n').filter((l) => l.trim()),
    })
  }

  const tripleCrossfitSection = isTripleThemeWodDate(wod.wodDate)
    ? buildTripleCrossfitSection(metcoes)
    : null

  if (tripleCrossfitSection) {
    sections.push(tripleCrossfitSection)
  } else {
    const metconSources = metcoes
      .map((metcon) => {
        const descRaw = metcon?.description || ''
        const desc = typeof descRaw === 'string' ? descRaw : ''
        const funcDescRaw = metcon?.functionalDescription || ''
        const funcDesc = typeof funcDescRaw === 'string' ? funcDescRaw : ''
        return { desc, funcDesc }
      })
      .filter(({ desc, funcDesc }) => desc.trim() || funcDesc.trim())

    const metconCount = metconSources.length

    metconSources.forEach(({ desc, funcDesc }, index) => {
      const label = resolveMetconPhaseLabel([desc, funcDesc], index, metconCount)
      const heading =
        index === 0 && isNewYearsEveWodDate(wod.wodDate) ? NEW_YEARS_EVE_METCON_HEADING : undefined
      const toLines = (text: string) =>
        text
          .split('\n')
          .map((l) => (heading ? stripNewYearsEveWeights(l) : l))
          .filter((l) => l.trim())
          .filter((l) => !heading || !isNewYearsEveHiddenLine(l))
      const hasBothMetcon = Boolean(desc.trim() && funcDesc.trim())

      if (hasBothMetcon) {
        sections.push({
          type: 'dual-section',
          label,
          crossfitLines: toLines(desc),
          functionalLines: toLines(funcDesc),
          heading,
        })
      } else if (desc.trim()) {
        const lines = toLines(desc)
        if (lines.length > 0) {
          sections.push({
            type: 'section',
            label,
            lines,
            heading,
          })
        }
      } else if (funcDesc.trim()) {
        const lines = toLines(funcDesc)
        if (lines.length > 0) {
          sections.push({
            type: 'section',
            label,
            lines,
            heading,
          })
        }
      }
    })
  }

  if (additional.trim()) {
    sections.push({
      type: 'section',
      label: 'ACCESORIOS',
      lines: additional.split('\n').filter((l) => l.trim()),
    })
  }
  return sections
}

function FunctionalMetconToggleButton({
  expanded,
  onToggle,
  className = '',
}: {
  expanded: boolean
  onToggle: () => void
  className?: string
}) {
  const theme = useDashboardTheme()
  return (
    <button
      type="button"
      role="switch"
      aria-checked={expanded}
      aria-label="Mostrar entreno funcional"
      onClick={onToggle}
      className={`inline-flex shrink-0 items-center gap-3 rounded-xl border bg-black/55 px-3.5 py-2.5 text-sm font-semibold text-gray-100 shadow-lg backdrop-blur-sm transition hover:bg-black/70 focus:outline-none focus-visible:ring-2 focus-visible:ring-[#42FFFF] sm:px-4 sm:py-3 sm:text-base ${className}`}
      style={{
        borderColor: expanded ? theme.sectionHeaderColor : 'rgba(255, 255, 255, 0.2)',
        boxShadow: expanded ? `0 0 14px ${theme.sectionHeaderColor}45` : undefined,
      }}
    >
      <span className="uppercase tracking-wider">Funcional</span>
      <span
        className="relative inline-flex h-7 w-14 items-center rounded-full border transition-colors duration-200"
        style={{
          backgroundColor: expanded ? `${theme.sectionHeaderColor}33` : 'rgba(255, 255, 255, 0.12)',
          borderColor: expanded ? theme.sectionHeaderColor : 'rgba(255, 255, 255, 0.25)',
        }}
      >
        <span
          className={`w-full text-[11px] font-bold uppercase tracking-wider transition-all duration-200 ${
            expanded ? 'pl-2 text-left' : 'pr-2 text-right text-gray-300'
          }`}
          style={expanded ? { color: theme.sectionHeaderColor } : undefined}
        >
          {expanded ? 'ON' : 'OFF'}
        </span>
        <span
          className={`pointer-events-none absolute top-0.5 h-5 w-5 rounded-full shadow transition-transform duration-200 ${
            expanded ? 'translate-x-8' : 'translate-x-0.5 bg-gray-300'
          }`}
          style={expanded ? { backgroundColor: theme.sectionHeaderColor } : undefined}
        />
      </span>
    </button>
  )
}

function slideCanToggleFunctional(
  slide: CarouselSlideSection | undefined
): slide is Extract<CarouselSlideSection, { type: 'dual-section' }> {
  if (!slide || slide.type !== 'dual-section') return false
  if (!isMetconPhaseLabel(slide.label)) return false
  return slide.functionalLines.some((line) => line.trim())
}

const SEDE_MAESTRA = 'SedeMaestra'

function filterWodsByDate(wods: WodDoc[], date: Date): WodDoc[] {
  const target = new Date(date)
  target.setHours(0, 0, 0, 0)
  return wods.filter((wod) => {
    const d = wod.wodDate
    if (!d) return false
    const wodDate = new Date(d)
    wodDate.setHours(0, 0, 0, 0)
    return wodDate.getTime() === target.getTime()
  })
}

export default function DashboardPage() {
  const router = useRouter()
  const [background, setBackground] = useState<(typeof NEW_YEAR_BACKGROUNDS)[number] | null>(null)
  const [titleFontClass, setTitleFontClass] = useState<TitleFontClass>(NEW_YEAR_TITLE_FONTS[0])
  useEffect(() => {
    setBackground(pickRandom(NEW_YEAR_BACKGROUNDS))
    setTitleFontClass(pickRandom(NEW_YEAR_TITLE_FONTS))
  }, [])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')
  const [allWods, setAllWods] = useState<WodDoc[]>([])
  const [adminHeadquarter, setAdminHeadquarter] = useState<string | null>(null)
  const [selectedWodDate, setSelectedWodDate] = useState(() => {
    const d = new Date()
    d.setHours(0, 0, 0, 0)
    return d
  })
  const [currentIndex, setCurrentIndex] = useState(0)
  const [isPaused, setIsPaused] = useState(true)
  const [showControls, setShowControls] = useState(false)
  // const [dateLabel, setDateLabel] = useState({
  //   weekday: '',
  //   datePart: '',
  //   full: '',
  // })
  const [lineHeightList, setLineHeightList] = useState(LINE_HEIGHT_DEFAULT)
  const [cardScale, setCardScale] = useState(CARD_SCALE_DEFAULT)
  const [fontSizeScale, setFontSizeScale] = useState(FONT_SIZE_DEFAULT)
  const [denseLineHeight, setDenseLineHeight] = useState(DENSE_LINE_HEIGHT_DEFAULT)
  const [denseCardScale, setDenseCardScale] = useState(DENSE_CARD_SCALE_DEFAULT)
  const [denseFontSize, setDenseFontSize] = useState(DENSE_FONT_SIZE_DEFAULT)
  const [showFunctionalMetcon, setShowFunctionalMetcon] = useState(false)
  const hideControlsTimeoutRef = useRef<ReturnType<typeof setTimeout> | null>(null)
  const [displayMode, setDisplayMode] = useState<DashboardDisplayMode>('tv')
  const [showLongContentHintModal, setShowLongContentHintModal] = useState(false)
  const [sessionUid, setSessionUid] = useState<string | null>(null)
  const [sessionPresencePeers, setSessionPresencePeers] = useState<SessionPresencePeer[]>([])
  const sessionDeviceIdRef = useRef('')
  const displayModeRef = useRef<DashboardDisplayMode>('tv')
  const applyingRemoteRef = useRef(false)
  const controlNamesStripRef = useRef<HTMLDivElement>(null)
  const controlStripSkipSyncRef = useRef(false)
  const controlNamesScrollSettleRef = useRef<ReturnType<typeof setTimeout> | null>(null)
  const latestSessionStateRef = useRef({
    currentIndex: 0,
    isPaused: true,
    lineHeightList: LINE_HEIGHT_DEFAULT,
    cardScale: CARD_SCALE_DEFAULT,
    fontSizeScale: FONT_SIZE_DEFAULT,
    denseLineHeight: DENSE_LINE_HEIGHT_DEFAULT,
    denseCardScale: DENSE_CARD_SCALE_DEFAULT,
    denseFontSize: DENSE_FONT_SIZE_DEFAULT,
    showFunctionalMetcon: false,
  })
  const lenRef = useRef(0)
  const useInfiniteRef = useRef(false)
  const hadAuthenticatedSessionRef = useRef(false)
  const sessionRecoveryInFlightRef = useRef(false)

  useEffect(() => {
    try {
      const stored = localStorage.getItem(STORAGE_KEY_DISPLAY_MODE)
      if (stored === 'tv' || stored === 'control') setDisplayMode(stored)
    } catch {
      // ignore
    }
  }, [])

  useEffect(() => {
    try {
      localStorage.setItem(STORAGE_KEY_DISPLAY_MODE, displayMode)
    } catch {
      // ignore
    }
  }, [displayMode])

  displayModeRef.current = displayMode

  useEffect(() => {
    if (!sessionUid) {
      setSessionPresencePeers([])
      return
    }
    return subscribeSessionPresence(sessionUid, setSessionPresencePeers)
  }, [sessionUid])

  useEffect(() => {
    if (!sessionUid) return
    sessionDeviceIdRef.current = getOrCreateSessionDeviceId()
    return registerSessionPresenceHeartbeat(
      sessionUid,
      () => sessionDeviceIdRef.current,
      () => displayModeRef.current
    )
  }, [sessionUid])

  useEffect(() => {
    try {
      const storedLine = localStorage.getItem(STORAGE_KEY_LINE_HEIGHT)
      if (storedLine !== null) {
        const n = parseFloat(storedLine)
        if (!Number.isNaN(n) && n >= LINE_HEIGHT_MIN && n <= LINE_HEIGHT_MAX) setLineHeightList(n)
      }
      const storedScale = localStorage.getItem(STORAGE_KEY_CARD_SCALE)
      if (storedScale !== null) {
        const s = parseFloat(storedScale)
        if (!Number.isNaN(s) && s >= CARD_SCALE_MIN && s <= CARD_SCALE_MAX) setCardScale(s)
      }
      const storedFont = localStorage.getItem(STORAGE_KEY_FONT_SIZE)
      if (storedFont !== null) {
        const f = parseFloat(storedFont)
        if (!Number.isNaN(f) && f >= FONT_SIZE_MIN && f <= FONT_SIZE_MAX) setFontSizeScale(f)
      }
      const storedDenseLine = localStorage.getItem(STORAGE_KEY_DENSE_LINE_HEIGHT)
      if (storedDenseLine !== null) {
        const n = parseFloat(storedDenseLine)
        if (!Number.isNaN(n) && n >= LINE_HEIGHT_MIN && n <= LINE_HEIGHT_MAX) setDenseLineHeight(n)
      }
      const storedDenseScale = localStorage.getItem(STORAGE_KEY_DENSE_CARD_SCALE)
      if (storedDenseScale !== null) {
        const s = parseFloat(storedDenseScale)
        if (!Number.isNaN(s) && s >= CARD_SCALE_MIN && s <= CARD_SCALE_MAX) setDenseCardScale(s)
      }
      const storedDenseFont = localStorage.getItem(STORAGE_KEY_DENSE_FONT_SIZE)
      if (storedDenseFont !== null) {
        const f = parseFloat(storedDenseFont)
        if (!Number.isNaN(f) && f >= FONT_SIZE_MIN && f <= FONT_SIZE_MAX) setDenseFontSize(f)
      }
    } catch {
      // ignore
    }
  }, [])

  useEffect(() => {
    try {
      localStorage.setItem(STORAGE_KEY_LINE_HEIGHT, String(lineHeightList))
    } catch {
      // ignore
    }
  }, [lineHeightList])

  useEffect(() => {
    try {
      localStorage.setItem(STORAGE_KEY_CARD_SCALE, String(cardScale))
    } catch {
      // ignore
    }
  }, [cardScale])

  useEffect(() => {
    try {
      localStorage.setItem(STORAGE_KEY_FONT_SIZE, String(fontSizeScale))
    } catch {
      // ignore
    }
  }, [fontSizeScale])

  useEffect(() => {
    try {
      localStorage.setItem(STORAGE_KEY_DENSE_LINE_HEIGHT, String(denseLineHeight))
    } catch {
      // ignore
    }
  }, [denseLineHeight])

  useEffect(() => {
    try {
      localStorage.setItem(STORAGE_KEY_DENSE_CARD_SCALE, String(denseCardScale))
    } catch {
      // ignore
    }
  }, [denseCardScale])

  useEffect(() => {
    try {
      localStorage.setItem(STORAGE_KEY_DENSE_FONT_SIZE, String(denseFontSize))
    } catch {
      // ignore
    }
  }, [denseFontSize])

  const isSedeMaestra = adminHeadquarter === SEDE_MAESTRA

  const { wods, showFallbackMessage, noWodForSelectedDate } = useMemo(() => {
    const today = new Date()
    today.setHours(0, 0, 0, 0)
    if (isSedeMaestra) {
      const forDate = filterWodsByDate(allWods, selectedWodDate)
      return {
        wods: forDate,
        showFallbackMessage: false,
        noWodForSelectedDate: allWods.length > 0 && forDate.length === 0,
      }
    }
    const todayWods = filterWodsByDate(allWods, today)
    const toShow = todayWods.length > 0 ? todayWods : allWods.length > 0 ? allWods.slice(0, 5) : []
    return {
      wods: toShow,
      showFallbackMessage: todayWods.length === 0 && allWods.length > 0,
      noWodForSelectedDate: false,
    }
  }, [allWods, selectedWodDate, isSedeMaestra])

  const currentWod = wods[0]
  const sections = getSections(currentWod)
  const carouselSections = sections.filter(
    (s): s is CarouselSlideSection =>
      s.type === 'section' || s.type === 'dual-section' || s.type === 'triple-crossfit'
  )
  const hasLongMetconOrStrengthSections = carouselSections.some(
    (slide) =>
      isTvDenseLayoutSection(slide) &&
      countSectionLinesForDensity(slide) >= DENSE_SECTION_LINE_THRESHOLD
  )
  const sectionsLengthRef = useRef(carouselSections.length)
  const currentIndexRef = useRef(0)
  sectionsLengthRef.current = carouselSections.length
  currentIndexRef.current = currentIndex
  const len = carouselSections.length
  const useInfinite = len > 1
  lenRef.current = len
  useInfiniteRef.current = useInfinite

  latestSessionStateRef.current = {
    currentIndex,
    isPaused,
    lineHeightList,
    cardScale,
    fontSizeScale,
    denseLineHeight,
    denseCardScale,
    denseFontSize,
    showFunctionalMetcon,
  }

  const slidesToRender = useMemo(() => {
    const keyCount = new Map<string, number>()
    return carouselSections.map((slideSection) => {
      const seed =
        slideSection.type === 'section'
          ? `section|${slideSection.label}|${slideSection.lines.join('|')}`
          : slideSection.type === 'dual-section'
            ? `dual|${slideSection.label}|${slideSection.crossfitLines.join('|')}|${slideSection.functionalLines.join('|')}`
            : `triple|${slideSection.label}|${slideSection.columns.map((col) => `${col.themeTitle}:${col.lines.join('|')}`).join('||')}`
      const count = (keyCount.get(seed) ?? 0) + 1
      keyCount.set(seed, count)
      return { ...slideSection, renderKey: `${seed}#${count}` }
    })
  }, [carouselSections])

  const controlNameSlideEntries = useMemo(() => {
    const keyCount = new Map<string, number>()
    return carouselSections.map((slideSection) => {
      const seed =
        slideSection.type === 'section'
          ? `section|${slideSection.label}|${slideSection.lines.join('|')}`
          : slideSection.type === 'dual-section'
            ? `dual|${slideSection.label}|${slideSection.crossfitLines.join('|')}|${slideSection.functionalLines.join('|')}`
            : `triple|${slideSection.label}|${slideSection.columns.map((col) => `${col.themeTitle}:${col.lines.join('|')}`).join('||')}`
      const count = (keyCount.get(seed) ?? 0) + 1
      keyCount.set(seed, count)
      return { slideSection, renderKey: `${seed}#${count}` }
    })
  }, [carouselSections])

  useEffect(() => {
    const unsubscribe = onAuthChange(async (user) => {
      if (!user) {
        setSessionUid(null)
        const explicitLogout = consumeExplicitLogoutIntent()
        if (explicitLogout || !hadAuthenticatedSessionRef.current) {
          sessionRecoveryInFlightRef.current = false
          await ensureSignedOutAndClearTransientAuthState()
          router.replace('/')
          return
        }
        const savedPin = getStoredDashboardPin()
        if (savedPin && !sessionRecoveryInFlightRef.current) {
          sessionRecoveryInFlightRef.current = true
          try {
            await loginWithPin(savedPin)
          } catch (err) {
            invalidateStoredDashboardPinIfAuthRejected(err)
            await ensureSignedOutAndClearTransientAuthState()
            setError(
              'No se pudo recuperar la sesión automáticamente. Vuelve a iniciar sesión con el PIN o revisa la conexión.'
            )
          } finally {
            sessionRecoveryInFlightRef.current = false
          }
          return
        }
        sessionRecoveryInFlightRef.current = false
        await ensureSignedOutAndClearTransientAuthState()
        router.replace('/')
        return
      }
      try {
        const isAdmin = await checkIsAdmin(user.uid)
        if (!isAdmin) {
          setSessionUid(null)
          await logoutUser()
          router.replace('/?error=no_admin')
          return
        }
      } catch {
        setSessionUid(null)
        router.replace('/')
        return
      }

      hadAuthenticatedSessionRef.current = true
      setSessionUid(user.uid)
      setError('')

      try {
        const idToken = await user.getIdToken()
        const res = await fetch('/api/wods', {
          method: 'GET',
          headers: { Authorization: `Bearer ${idToken}` },
        })
        const payload = (await res.json().catch(() => ({}))) as Partial<WodsApiResponse> & {
          error?: string
        }
        if (!res.ok) {
          throw new Error(payload.error || 'Error al cargar WODs')
        }
        const loadedWods = Array.isArray(payload.wods) ? payload.wods : []

        if (loadedWods.length === 0) {
          setError(
            'No se encontraron WODs en Firestore. Asegúrate de tener documentos en la ruta: /crossfitconnect-app/nuevaVersion/wods/'
          )
          setLoading(false)
          return
        }

        const sorted = [...loadedWods].sort((a, b) => {
          const getTime = (w: WodDoc) => {
            const d = w.wodDate
            if (!d) return 0
            const date = new Date(d)
            return date.getTime()
          }
          return getTime(b) - getTime(a)
        })

        setAllWods(sorted)
        const headquarter = typeof payload.headquarter === 'string' ? payload.headquarter : null
        setAdminHeadquarter(headquarter)
      } catch (_err) {
        setError(
          `Error al cargar WODs. Verifica tu configuración de Firebase y las reglas de seguridad.`
        )
      } finally {
        setLoading(false)
      }
    })

    return () => unsubscribe()
  }, [router])

  // Con fade ya no necesitamos skipTransition

  useEffect(() => {
    if (displayMode !== 'tv' || isPaused || !useInfinite) return
    const interval = setInterval(() => {
      const n = sectionsLengthRef.current
      if (n <= 1) return
      setCurrentIndex((i) => (i === n - 1 ? 0 : i + 1))
    }, 5500)
    return () => clearInterval(interval)
  }, [displayMode, isPaused, useInfinite])

  useEffect(() => {
    if (carouselSections.length > 0) {
      setCurrentIndex((i) => Math.min(i, carouselSections.length - 1))
    }
  }, [carouselSections.length])

  useEffect(() => {
    if (!sessionUid) return
    return subscribeControlSession(sessionUid, (data) => {
      if (data == null) return
      const prev = latestSessionStateRef.current
      let delta = false
      const slideCount = lenRef.current
      const infinite = useInfiniteRef.current

      if (data.currentIndex !== undefined) {
        const c = clampSessionCurrentIndex(data.currentIndex, slideCount, infinite)
        if (c !== prev.currentIndex) {
          delta = true
          setCurrentIndex(c)
        }
      }
      if (data.isPaused !== undefined && data.isPaused !== prev.isPaused) {
        delta = true
        setIsPaused(data.isPaused)
      }
      if (
        data.lineHeight !== undefined &&
        !nearlyEqualSessionNumber(data.lineHeight, prev.lineHeightList)
      ) {
        delta = true
        setLineHeightList(data.lineHeight)
      }
      if (
        data.cardScale !== undefined &&
        !nearlyEqualSessionNumber(data.cardScale, prev.cardScale)
      ) {
        delta = true
        setCardScale(data.cardScale)
      }
      if (
        data.fontSize !== undefined &&
        !nearlyEqualSessionNumber(data.fontSize, prev.fontSizeScale)
      ) {
        delta = true
        setFontSizeScale(data.fontSize)
      }
      if (
        data.denseLineHeight !== undefined &&
        !nearlyEqualSessionNumber(data.denseLineHeight, prev.denseLineHeight)
      ) {
        delta = true
        setDenseLineHeight(data.denseLineHeight)
      }
      if (
        data.denseCardScale !== undefined &&
        !nearlyEqualSessionNumber(data.denseCardScale, prev.denseCardScale)
      ) {
        delta = true
        setDenseCardScale(data.denseCardScale)
      }
      if (
        data.denseFontSize !== undefined &&
        !nearlyEqualSessionNumber(data.denseFontSize, prev.denseFontSize)
      ) {
        delta = true
        setDenseFontSize(data.denseFontSize)
      }
      if (
        data.showFunctionalMetcon !== undefined &&
        data.showFunctionalMetcon !== prev.showFunctionalMetcon
      ) {
        delta = true
        setShowFunctionalMetcon(data.showFunctionalMetcon)
      }
      if (delta) applyingRemoteRef.current = true
    })
  }, [sessionUid])

  useEffect(() => {
    if (!sessionUid) return
    if (applyingRemoteRef.current) {
      applyingRemoteRef.current = false
      return
    }
    void updateControlSession(sessionUid, {
      currentIndex,
      isPaused,
      lineHeight: lineHeightList,
      cardScale,
      fontSize: fontSizeScale,
      denseLineHeight,
      denseCardScale,
      denseFontSize,
      showFunctionalMetcon,
    }).catch(() => {
      // permisos Firestore o red; no bloquear UI
    })
  }, [
    sessionUid,
    currentIndex,
    isPaused,
    lineHeightList,
    cardScale,
    fontSizeScale,
    denseLineHeight,
    denseCardScale,
    denseFontSize,
    showFunctionalMetcon,
  ])

  useEffect(() => {
    const HIDE_DELAY_MS = 2500

    const scheduleHide = () => {
      if (hideControlsTimeoutRef.current) clearTimeout(hideControlsTimeoutRef.current)
      hideControlsTimeoutRef.current = setTimeout(() => {
        setShowControls(false)
        hideControlsTimeoutRef.current = null
      }, HIDE_DELAY_MS)
    }

    const show = () => {
      setShowControls(true)
      scheduleHide()
    }

    window.addEventListener('mousemove', show)
    window.addEventListener('touchstart', show)
    window.addEventListener('touchmove', show)

    return () => {
      window.removeEventListener('mousemove', show)
      window.removeEventListener('touchstart', show)
      window.removeEventListener('touchmove', show)
      if (hideControlsTimeoutRef.current) clearTimeout(hideControlsTimeoutRef.current)
    }
  }, [])

  const handleLogout = async () => {
    try {
      markExplicitLogoutIntent()
      await logoutUser()
      router.replace('/')
    } catch {
      consumeExplicitLogoutIntent()
      setError('Error al cerrar sesión')
    }
  }

  // Con fade ya no necesitamos handleTransitionEnd

  const goPrev = useCallback(() => {
    if (!useInfinite) return
    setCurrentIndex((i) => (i === 0 ? len - 1 : i - 1))
  }, [len, useInfinite])
  const goNext = useCallback(() => {
    if (!useInfinite) return
    setCurrentIndex((i) => (i === len - 1 ? 0 : i + 1))
  }, [len, useInfinite])

  // useEffect(() => {
  //   const updateDateLabel = () => {
  //     const now = new Date()
  //     const locale = 'es-ES'
  //     const dateToShow = isSedeMaestra ? selectedWodDate : now
  //     const weekday = dateToShow.toLocaleDateString(locale, {
  //       weekday: 'long',
  //     })
  //     const datePart = dateToShow.toLocaleDateString(locale, {
  //       year: 'numeric',
  //       month: 'long',
  //       day: 'numeric',
  //     })
  //     setDateLabel({
  //       weekday,
  //       datePart,
  //       full: `${weekday}, ${datePart}`,
  //     })
  //   }
  //   updateDateLabel()
  // }, [isSedeMaestra, selectedWodDate])

  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'ArrowLeft') {
        goPrev()
      } else if (e.key === 'ArrowRight') {
        goNext()
      }
    }
    window.addEventListener('keydown', handleKeyDown)
    return () => window.removeEventListener('keydown', handleKeyDown)
  }, [goPrev, goNext])

  const controlsVisible = displayMode === 'control' || showControls

  useEffect(() => {
    if (displayMode === 'control' && hasLongMetconOrStrengthSections) {
      setShowLongContentHintModal(true)
      return
    }
    setShowLongContentHintModal(false)
  }, [displayMode, hasLongMetconOrStrengthSections])

  const controlStripLogicalIndex = useMemo(() => {
    if (len === 0) return 0
    if (useInfinite && currentIndex === len) return 0
    return Math.min(currentIndex, len - 1)
  }, [currentIndex, len, useInfinite])

  const activeSlide = len > 0 ? slidesToRender[controlStripLogicalIndex] : undefined
  const activePhaseLabel = activeSlide?.label ?? null
  const activeHeading =
    activeSlide && activeSlide.type !== 'triple-crossfit' ? activeSlide.heading : undefined
  const canToggleFunctionalMetcon = slideCanToggleFunctional(activeSlide)

  const settleControlStripIndex = useCallback(() => {
    const el = controlNamesStripRef.current
    if (!el || len < 2) return
    const w = el.clientWidth
    if (w <= 0) return
    const i = Math.round(el.scrollLeft / w)
    const clamped = Math.max(0, Math.min(len - 1, i))
    setCurrentIndex((prev) => {
      const prevLogical = useInfinite && prev === len ? 0 : Math.min(prev, len - 1)
      if (clamped === prevLogical) return prev
      return clamped
    })
  }, [len, useInfinite])

  const handleControlNamesScroll = useCallback(() => {
    if (controlStripSkipSyncRef.current) return
    if (controlNamesScrollSettleRef.current) clearTimeout(controlNamesScrollSettleRef.current)
    controlNamesScrollSettleRef.current = setTimeout(() => {
      controlNamesScrollSettleRef.current = null
      settleControlStripIndex()
    }, 100)
  }, [settleControlStripIndex])

  useLayoutEffect(() => {
    if (displayMode !== 'control') return
    const el = controlNamesStripRef.current
    if (!el || len < 2) return

    const syncStripScroll = () => {
      const w = el.clientWidth
      if (w <= 0) return
      const target = controlStripLogicalIndex * w
      if (Math.abs(el.scrollLeft - target) <= 2) return
      controlStripSkipSyncRef.current = true
      el.scrollTo({ left: target, behavior: 'instant' })
      requestAnimationFrame(() => {
        controlStripSkipSyncRef.current = false
      })
    }

    syncStripScroll()
    const ro = new ResizeObserver(() => {
      syncStripScroll()
    })
    ro.observe(el)
    return () => ro.disconnect()
  }, [displayMode, controlStripLogicalIndex, len])

  useEffect(() => {
    return () => {
      if (controlNamesScrollSettleRef.current) clearTimeout(controlNamesScrollSettleRef.current)
    }
  }, [])

  const themeDateSource = isSedeMaestra
    ? selectedWodDate
    : (currentWod?.wodDate ?? new Date())
  const dashboardTheme = isTripleThemeWodDate(themeDateSource)
    ? PINK_LOVE_DASHBOARD_THEME
    : DEFAULT_DASHBOARD_THEME

  // Mientras cargan los WODs se usa la fecha de hoy, para no mostrar antes un fondo al azar.
  const isNewYearsEve = isNewYearsEveWodDate(currentWod?.wodDate ?? (loading ? Date.now() : null))
  const activeBackground = isNewYearsEve ? newYearsEveBg : background

  return (
    <DashboardThemeContext.Provider value={dashboardTheme}>
      <TitleFontClassContext.Provider
        value={isNewYearsEve ? 'font-blue-mirage' : titleFontClass}
      >
      <div
        className="dark relative min-h-screen flex flex-col"
        style={{ background: dashboardTheme.pageBackground }}
      >
      {activeBackground && (
        <div
          className="pointer-events-none fixed inset-0 z-0 overflow-hidden"
          aria-hidden="true"
        >
          <Image
            src={activeBackground}
            alt=""
            fill
            sizes="100vw"
            className="object-cover object-center select-none"
            unoptimized
            priority
          />
          <div className="absolute inset-0 bg-black/55" />
        </div>
      )}
      <div
        className="pointer-events-none absolute inset-0 z-0 flex items-center justify-center overflow-hidden"
        aria-hidden="true"
      >
        <Image
          src="/sollte_blanco.png"
          alt=""
          width={900}
          height={900}
          className="h-[min(72vmin,42rem)] w-[min(72vmin,42rem)] object-contain opacity-[0.06] blur-[2px] mix-blend-screen select-none"
          unoptimized
          priority
        />
      </div>
      {displayMode === 'tv' && isSedeMaestra && (
        <div className="pointer-events-none fixed left-2 top-2 z-40 flex max-w-[min(34rem,calc(100vw-1rem))] flex-col gap-3.5 sm:left-3 sm:top-3 sm:gap-4">
          <label
            className={`inline-flex w-fit items-center gap-4 rounded-[1.6rem] border border-white/45 bg-transparent px-8 py-5 text-xl sm:text-2xl text-[#333] dark:text-gray-200 shadow-[0_12px_26px_-12px_rgba(15,23,42,0.65)] transition-opacity duration-300 dark:border-white/15 dark:bg-transparent ${
              controlsVisible
                ? 'opacity-100 pointer-events-auto'
                : 'opacity-0 pointer-events-none'
            }`}
          >
            <span className="font-medium whitespace-nowrap">WOD del día</span>
            <input
              type="date"
              value={
                selectedWodDate.getFullYear() +
                '-' +
                String(selectedWodDate.getMonth() + 1).padStart(2, '0') +
                '-' +
                String(selectedWodDate.getDate()).padStart(2, '0')
              }
              onChange={(e) => {
                const val = e.target.value
                if (val) {
                  const d = new Date(`${val}T12:00:00`)
                  d.setHours(0, 0, 0, 0)
                  setSelectedWodDate(d)
                }
              }}
              className="rounded-xl border border-[#d0d0d0] dark:border-gray-500 bg-white dark:bg-[#2a2a2a] text-[#333] dark:text-gray-200 px-3.5 py-2 text-xl sm:text-2xl focus:outline-none focus:ring-2 focus:ring-[#4A90E2]"
            />
          </label>
        </div>
      )}
      {/* Fecha superior derecha (TV) — oculta temporalmente
      {displayMode === 'tv' && (
        <div className="pointer-events-none fixed right-2 top-2 z-40 sm:right-3 sm:top-3">
          <div className="pointer-events-auto inline-flex max-w-[min(38rem,calc(100vw-1rem))] items-center px-8 py-5 sm:px-9 sm:py-5">
            <p
              className="text-[#333] dark:text-gray-200 text-xl sm:text-2xl md:text-3xl font-semibold tracking-wide leading-tight text-center"
              title={dateLabel.full}
            >
              <span className="block whitespace-nowrap">
                {dateLabel.weekday}, {dateLabel.datePart}
              </span>
            </p>
          </div>
        </div>
      )}
      */}

      {displayMode === 'tv' && (
        <div className="pointer-events-none fixed bottom-2 left-2 z-50 flex flex-row flex-wrap items-end gap-2 sm:bottom-3 sm:left-2">
          {canToggleFunctionalMetcon && (
            <FunctionalMetconToggleButton
              expanded={showFunctionalMetcon}
              onToggle={() => setShowFunctionalMetcon((open) => !open)}
              className="pointer-events-auto ml-8"
            />
          )}
          <div
            className={`flex flex-row flex-wrap gap-2 transition-opacity duration-300 ${
              showControls ? 'pointer-events-auto opacity-100' : 'hidden'
            }`}
          >
          <fieldset
            className={`flex flex-col gap-2 ${dashboardControlPanel3dClassName} px-3 py-3 sm:px-3.5 sm:py-3.5 min-w-[150px] sm:min-w-[175px]`}
            aria-label="Tamaño de tarjetas"
          >
            <legend className="text-sm sm:text-base font-semibold text-[#333] dark:text-gray-200">
              Tamaño tarjetas
            </legend>
            <div className="flex items-center justify-between gap-2">
              <button
                type="button"
                onClick={() =>
                  setCardScale((v) =>
                    Math.max(CARD_SCALE_MIN, Math.round((v - CARD_SCALE_STEP) * 100) / 100)
                  )
                }
                className="flex items-center justify-center w-9 h-9 sm:w-10 sm:h-10 rounded-lg bg-[#4A90E2] hover:bg-[#3A7BC8] active:scale-95 text-white text-lg font-bold transition-all duration-200 focus:outline-none focus-visible:ring-2 focus-visible:ring-[#4A90E2] focus-visible:ring-offset-2"
                aria-label="Reducir tamaño de tarjetas"
              >
                −
              </button>
              <span className="tabular-nums text-base sm:text-lg font-semibold text-[#4A90E2] dark:text-[#60a5fa] min-w-[2.25rem] text-center">
                {cardScale.toFixed(2)}
              </span>
              <button
                type="button"
                onClick={() =>
                  setCardScale((v) =>
                    Math.min(CARD_SCALE_MAX, Math.round((v + CARD_SCALE_STEP) * 100) / 100)
                  )
                }
                className="flex items-center justify-center w-9 h-9 sm:w-10 sm:h-10 rounded-lg bg-[#4A90E2] hover:bg-[#3A7BC8] active:scale-95 text-white text-lg font-bold transition-all duration-200 focus:outline-none focus-visible:ring-2 focus-visible:ring-[#4A90E2] focus-visible:ring-offset-2"
                aria-label="Aumentar tamaño de tarjetas"
              >
                +
              </button>
            </div>
          </fieldset>
          <fieldset
            className={`flex flex-col gap-2 ${dashboardControlPanel3dClassName} px-3 py-3 sm:px-3.5 sm:py-3.5 min-w-[150px] sm:min-w-[175px]`}
            aria-label="Ajuste de interlineado"
          >
            <legend className="text-sm sm:text-base font-semibold text-[#333] dark:text-gray-200">
              Interlineado
            </legend>
            <div className="flex items-center justify-between gap-2">
              <button
                type="button"
                onClick={() =>
                  setLineHeightList((v) =>
                    Math.max(LINE_HEIGHT_MIN, Math.round((v - LINE_HEIGHT_STEP) * 10) / 10)
                  )
                }
                className="flex items-center justify-center w-9 h-9 sm:w-10 sm:h-10 rounded-lg bg-[#4A90E2] hover:bg-[#3A7BC8] active:scale-95 text-white text-lg font-bold transition-all duration-200 focus:outline-none focus-visible:ring-2 focus-visible:ring-[#4A90E2] focus-visible:ring-offset-2"
                aria-label="Reducir interlineado"
              >
                −
              </button>
              <span className="tabular-nums text-base sm:text-lg font-semibold text-[#4A90E2] dark:text-[#60a5fa] min-w-[2.25rem] text-center">
                {lineHeightList.toFixed(1)}
              </span>
              <button
                type="button"
                onClick={() =>
                  setLineHeightList((v) =>
                    Math.min(LINE_HEIGHT_MAX, Math.round((v + LINE_HEIGHT_STEP) * 10) / 10)
                  )
                }
                className="flex items-center justify-center w-9 h-9 sm:w-10 sm:h-10 rounded-lg bg-[#4A90E2] hover:bg-[#3A7BC8] active:scale-95 text-white text-lg font-bold transition-all duration-200 focus:outline-none focus-visible:ring-2 focus-visible:ring-[#4A90E2] focus-visible:ring-offset-2"
                aria-label="Aumentar interlineado"
              >
                +
              </button>
            </div>
          </fieldset>
          <fieldset
            className={`flex flex-col gap-2 ${dashboardControlPanel3dClassName} px-3 py-3 sm:px-3.5 sm:py-3.5 min-w-[150px] sm:min-w-[175px]`}
            aria-label="Tamaño de fuente"
          >
            <legend className="text-sm sm:text-base font-semibold text-[#333] dark:text-gray-200">
              Tamaño fuente
            </legend>
            <div className="flex items-center justify-between gap-2">
              <button
                type="button"
                onClick={() =>
                  setFontSizeScale((v) =>
                    Math.max(FONT_SIZE_MIN, Math.round((v - FONT_SIZE_STEP) * 1000) / 1000)
                  )
                }
                className="flex items-center justify-center w-9 h-9 sm:w-10 sm:h-10 rounded-lg bg-[#4A90E2] hover:bg-[#3A7BC8] active:scale-95 text-white text-lg font-bold transition-all duration-200 focus:outline-none focus-visible:ring-2 focus-visible:ring-[#4A90E2] focus-visible:ring-offset-2"
                aria-label="Reducir tamaño de fuente"
              >
                −
              </button>
              <span className="tabular-nums text-base sm:text-lg font-semibold text-[#4A90E2] dark:text-[#60a5fa] min-w-[2.25rem] text-center">
                {fontSizeScale.toFixed(2)}
              </span>
              <button
                type="button"
                onClick={() =>
                  setFontSizeScale((v) =>
                    Math.min(FONT_SIZE_MAX, Math.round((v + FONT_SIZE_STEP) * 1000) / 1000)
                  )
                }
                className="flex items-center justify-center w-9 h-9 sm:w-10 sm:h-10 rounded-lg bg-[#4A90E2] hover:bg-[#3A7BC8] active:scale-95 text-white text-lg font-bold transition-all duration-200 focus:outline-none focus-visible:ring-2 focus-visible:ring-[#4A90E2] focus-visible:ring-offset-2"
                aria-label="Aumentar tamaño de fuente"
              >
                +
              </button>
            </div>
          </fieldset>
          <fieldset
            className={`flex flex-col gap-2 ${dashboardControlPanel3dBlueClassName} px-3 py-3 sm:px-4 sm:py-4 min-w-[160px] sm:min-w-[190px] ${hasLongMetconOrStrengthSections ? '' : 'hidden'}`}
            aria-label="Tamaño de tarjetas para metcon y strength extensos"
          >
            <legend className="text-base sm:text-lg font-semibold text-[#333] dark:text-gray-200">
              Tarjetas largas Met/Str
            </legend>
            <div className="flex items-center justify-between gap-3">
              <button
                type="button"
                onClick={() =>
                  setDenseCardScale((v) =>
                    Math.max(CARD_SCALE_MIN, Math.round((v - CARD_SCALE_STEP) * 100) / 100)
                  )
                }
                className="flex items-center justify-center w-10 h-10 sm:w-11 sm:h-11 rounded-lg bg-[#4A90E2] hover:bg-[#3A7BC8] active:scale-95 text-white text-xl font-bold transition-all duration-200 focus:outline-none focus-visible:ring-2 focus-visible:ring-[#4A90E2] focus-visible:ring-offset-2"
                aria-label="Reducir tamaño de tarjetas largas"
              >
                −
              </button>
              <span className="tabular-nums text-lg sm:text-xl font-semibold text-[#4A90E2] dark:text-[#60a5fa] min-w-[2.5rem] text-center">
                {denseCardScale.toFixed(2)}
              </span>
              <button
                type="button"
                onClick={() =>
                  setDenseCardScale((v) =>
                    Math.min(CARD_SCALE_MAX, Math.round((v + CARD_SCALE_STEP) * 100) / 100)
                  )
                }
                className="flex items-center justify-center w-10 h-10 sm:w-11 sm:h-11 rounded-lg bg-[#4A90E2] hover:bg-[#3A7BC8] active:scale-95 text-white text-xl font-bold transition-all duration-200 focus:outline-none focus-visible:ring-2 focus-visible:ring-[#4A90E2] focus-visible:ring-offset-2"
                aria-label="Aumentar tamaño de tarjetas largas"
              >
                +
              </button>
            </div>
          </fieldset>
          <fieldset
            className={`flex flex-col gap-2 ${dashboardControlPanel3dBlueClassName} px-3 py-3 sm:px-4 sm:py-4 min-w-[160px] sm:min-w-[190px] ${hasLongMetconOrStrengthSections ? '' : 'hidden'}`}
            aria-label="Interlineado para metcon y strength extensos"
          >
            <legend className="text-base sm:text-lg font-semibold text-[#333] dark:text-gray-200">
              Interlineado largas Met/Str
            </legend>
            <div className="flex items-center justify-between gap-3">
              <button
                type="button"
                onClick={() =>
                  setDenseLineHeight((v) =>
                    Math.max(LINE_HEIGHT_MIN, Math.round((v - LINE_HEIGHT_STEP) * 10) / 10)
                  )
                }
                className="flex items-center justify-center w-10 h-10 sm:w-11 sm:h-11 rounded-lg bg-[#4A90E2] hover:bg-[#3A7BC8] active:scale-95 text-white text-xl font-bold transition-all duration-200 focus:outline-none focus-visible:ring-2 focus-visible:ring-[#4A90E2] focus-visible:ring-offset-2"
                aria-label="Reducir interlineado largas"
              >
                −
              </button>
              <span className="tabular-nums text-lg sm:text-xl font-semibold text-[#4A90E2] dark:text-[#60a5fa] min-w-[2.5rem] text-center">
                {denseLineHeight.toFixed(1)}
              </span>
              <button
                type="button"
                onClick={() =>
                  setDenseLineHeight((v) =>
                    Math.min(LINE_HEIGHT_MAX, Math.round((v + LINE_HEIGHT_STEP) * 10) / 10)
                  )
                }
                className="flex items-center justify-center w-10 h-10 sm:w-11 sm:h-11 rounded-lg bg-[#4A90E2] hover:bg-[#3A7BC8] active:scale-95 text-white text-xl font-bold transition-all duration-200 focus:outline-none focus-visible:ring-2 focus-visible:ring-[#4A90E2] focus-visible:ring-offset-2"
                aria-label="Aumentar interlineado largas"
              >
                +
              </button>
            </div>
          </fieldset>
          <fieldset
            className={`flex flex-col gap-2 ${dashboardControlPanel3dBlueClassName} px-3 py-3 sm:px-4 sm:py-4 min-w-[160px] sm:min-w-[190px] ${hasLongMetconOrStrengthSections ? '' : 'hidden'}`}
            aria-label="Tamaño de fuente para metcon y strength extensos"
          >
            <legend className="text-base sm:text-lg font-semibold text-[#333] dark:text-gray-200">
              Fuente largas Met/Str
            </legend>
            <div className="flex items-center justify-between gap-3">
              <button
                type="button"
                onClick={() =>
                  setDenseFontSize((v) =>
                    Math.max(FONT_SIZE_MIN, Math.round((v - FONT_SIZE_STEP) * 1000) / 1000)
                  )
                }
                className="flex items-center justify-center w-10 h-10 sm:w-11 sm:h-11 rounded-lg bg-[#4A90E2] hover:bg-[#3A7BC8] active:scale-95 text-white text-xl font-bold transition-all duration-200 focus:outline-none focus-visible:ring-2 focus-visible:ring-[#4A90E2] focus-visible:ring-offset-2"
                aria-label="Reducir tamaño de fuente largas"
              >
                −
              </button>
              <span className="tabular-nums text-lg sm:text-xl font-semibold text-[#4A90E2] dark:text-[#60a5fa] min-w-[2.5rem] text-center">
                {denseFontSize.toFixed(2)}
              </span>
              <button
                type="button"
                onClick={() =>
                  setDenseFontSize((v) =>
                    Math.min(FONT_SIZE_MAX, Math.round((v + FONT_SIZE_STEP) * 1000) / 1000)
                  )
                }
                className="flex items-center justify-center w-10 h-10 sm:w-11 sm:h-11 rounded-lg bg-[#4A90E2] hover:bg-[#3A7BC8] active:scale-95 text-white text-xl font-bold transition-all duration-200 focus:outline-none focus-visible:ring-2 focus-visible:ring-[#4A90E2] focus-visible:ring-offset-2"
                aria-label="Aumentar tamaño de fuente largas"
              >
                +
              </button>
            </div>
          </fieldset>
          </div>
        </div>
      )}

      <div
        className={`fixed bottom-4 sm:bottom-6 z-50 flex flex-row-reverse items-center gap-3 sm:gap-4 transition-opacity duration-300 pointer-events-none ${
          displayMode === 'control' && useInfinite
            ? 'right-[13rem] sm:right-[15rem]'
            : displayMode === 'control'
              ? 'right-[8.5rem] sm:right-40'
              : 'right-16 sm:right-24'
        } ${controlsVisible ? 'opacity-100 pointer-events-auto' : 'opacity-0'}`}
      >
        {displayMode === 'control' && useInfinite && (
          <button
            type="button"
            onClick={() => setIsPaused((p) => !p)}
            className="flex shrink-0 items-center justify-center h-14 w-14 sm:h-16 sm:w-16 rounded-full bg-[#4A90E2] text-white shadow-lg hover:bg-[#3A7BC8] hover:shadow-xl active:scale-95 transition-all duration-300 focus:outline-none focus-visible:ring-2 focus-visible:ring-[#4A90E2] focus-visible:ring-offset-2"
            aria-label={isPaused ? 'Reanudar carrusel en TV' : 'Pausar carrusel en TV'}
            aria-pressed={isPaused}
          >
            {isPaused ? (
              <svg
                className="h-7 w-7 sm:h-8 sm:w-8"
                viewBox="0 0 24 24"
                fill="currentColor"
                aria-hidden
              >
                <path d="M8 5v14l11-7z" />
              </svg>
            ) : (
              <svg
                className="h-7 w-7 sm:h-8 sm:w-8"
                viewBox="0 0 24 24"
                fill="currentColor"
                aria-hidden
              >
                <path d="M6 4h4v16H6V4zm8 0h4v16h-4V4z" />
              </svg>
            )}
          </button>
        )}
        <button
          type="button"
          onClick={() => setDisplayMode((m) => (m === 'tv' ? 'control' : 'tv'))}
          className={`flex shrink-0 items-center justify-center rounded-full bg-[#4A90E2] text-white shadow-lg hover:bg-[#3A7BC8] hover:shadow-xl active:scale-95 transition-all duration-300 focus:outline-none focus-visible:ring-2 focus-visible:ring-[#4A90E2] focus-visible:ring-offset-2 ${
            displayMode === 'control'
              ? 'h-14 w-14 sm:h-16 sm:w-16'
              : 'h-10 w-10 sm:h-12 sm:w-12 md:h-14 md:w-14'
          }`}
          aria-label={displayMode === 'tv' ? 'Cambiar a modo control (móvil)' : 'Cambiar a modo TV'}
          title={displayMode === 'tv' ? 'Modo control' : 'Modo TV'}
        >
          {displayMode === 'tv' ? (
            <svg
              className="h-5 w-5 sm:h-6 sm:w-6"
              viewBox="0 0 24 24"
              fill="none"
              stroke="currentColor"
              strokeWidth="2"
              strokeLinecap="round"
              strokeLinejoin="round"
              aria-hidden
            >
              <rect x="6" y="2" width="12" height="20" rx="2" ry="2" />
              <path d="M12 18h.01" />
            </svg>
          ) : (
            <svg
              className="h-7 w-7 sm:h-8 sm:w-8"
              viewBox="0 0 24 24"
              fill="none"
              stroke="currentColor"
              strokeWidth="2"
              strokeLinecap="round"
              strokeLinejoin="round"
              aria-hidden
            >
              <rect x="2" y="4" width="20" height="12" rx="2" ry="2" />
              <path d="M8 20h8" />
              <path d="M12 16v4" />
            </svg>
          )}
        </button>
      </div>

      <button
        type="button"
        onClick={handleLogout}
        className={`fixed bottom-4 sm:bottom-6 right-3 sm:right-6 z-50 flex items-center justify-center rounded-full bg-[#4A90E2] text-white shadow-lg hover:bg-[#3A7BC8] hover:shadow-xl active:scale-95 transition-all duration-300 pointer-events-none ${
          displayMode === 'control'
            ? 'h-14 w-14 sm:h-16 sm:w-16'
            : 'h-10 w-10 sm:h-12 sm:w-12 md:h-14 md:w-14'
        } ${controlsVisible ? 'opacity-100 pointer-events-auto' : 'opacity-0'}`}
        aria-label="Cerrar sesión"
      >
        <svg
          className={displayMode === 'control' ? 'h-7 w-7 sm:h-8 sm:w-8' : 'h-5 w-5 sm:h-6 sm:w-6'}
          viewBox="0 0 24 24"
          fill="none"
          stroke="currentColor"
          strokeWidth="2"
          strokeLinecap="round"
          strokeLinejoin="round"
        >
          <path d="M9 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h4" />
          <polyline points="16 17 21 12 16 7" />
          <line x1="21" y1="12" x2="9" y2="12" />
        </svg>
      </button>

      {displayMode === 'tv' && useInfinite && (
        <button
          type="button"
          onClick={() => setIsPaused((p) => !p)}
          className={`fixed top-20 sm:top-24 right-3 sm:right-6 z-50 flex items-center justify-center w-10 h-10 sm:w-12 sm:h-12 md:w-14 md:h-14 rounded-full bg-[#4A90E2] text-white shadow-lg hover:bg-[#3A7BC8] hover:shadow-xl active:scale-95 transition-all duration-300 ${
            showControls ? 'opacity-100 pointer-events-auto' : 'opacity-0 pointer-events-none'
          }`}
          aria-label={isPaused ? 'Reanudar carrusel' : 'Pausar carrusel'}
          aria-pressed={isPaused}
        >
          {isPaused ? (
            <svg
              className="w-5 h-5 sm:w-6 sm:h-6"
              viewBox="0 0 24 24"
              fill="currentColor"
              aria-hidden
            >
              <path d="M8 5v14l11-7z" />
            </svg>
          ) : (
            <svg
              className="w-5 h-5 sm:w-6 sm:h-6"
              viewBox="0 0 24 24"
              fill="currentColor"
              aria-hidden
            >
              <path d="M6 4h4v16H6V4zm8 0h4v16h-4V4z" />
            </svg>
          )}
        </button>
      )}

      <div className="relative z-10 flex-1 flex flex-col min-h-0 overflow-hidden">
        <main
          className={`flex-1 flex flex-col min-h-0 w-full overflow-hidden relative ${
            displayMode === 'tv'
              ? 'max-w-none mx-0 px-0'
              : 'max-w-[98vw] sm:max-w-[95vw] mx-auto p-1 sm:p-[0.3rem]'
          }`}
        >
          {loading && (
            <div className="flex-1 flex flex-col items-center justify-center min-h-0">
              <div className="w-8 h-8 sm:w-10 sm:h-10 border-4 border-[#f3f3f3] dark:border-gray-700 border-t-[#4A90E2] rounded-full animate-spin" />
              <p className="mt-3 sm:mt-4 text-[#666] dark:text-gray-400 text-base sm:text-xl md:text-2xl lg:text-3xl">
                Cargando WODs...
              </p>
            </div>
          )}

          {error && (
            <div className="bg-[#fee] dark:bg-red-900/30 text-[#c33] dark:text-red-300 p-3 sm:p-4 rounded-lg mb-3 sm:mb-4 border-l-4 border-[#c33] dark:border-red-500 text-sm sm:text-base md:text-xl lg:text-3xl">
              {error}
            </div>
          )}

          {!loading && !error && (
            <>
              {displayMode === 'control' && (
                <div
                  className="absolute inset-0 flex w-full flex-col items-stretch overflow-y-auto [&::-webkit-scrollbar]:hidden p-4 pb-36 sm:p-6 sm:pb-40"
                  style={{ scrollbarWidth: 'none', msOverflowStyle: 'none' }}
                >
                  {showLongContentHintModal && (
                    <div className="fixed inset-0 z-[70] flex items-center justify-center bg-black/55 p-4">
                      <div className="w-full max-w-md rounded-2xl border border-blue-200 bg-white p-5 shadow-2xl dark:border-blue-800 dark:bg-[#2f2f2f]">
                        <h3 className="text-base font-bold text-[#333] dark:text-gray-100 sm:text-lg">
                          Hay tarjetas con mucho contenido
                        </h3>
                        <p className="mt-2 text-sm leading-relaxed text-[#555] dark:text-gray-300">
                          Puedes ajustarlas con los parametros{' '}
                          <span className="font-semibold text-[#333] dark:text-gray-100">
                            &quot;Largas Met/Str&quot;
                          </span>
                          .
                        </p>
                        <div className="mt-4 flex justify-end">
                          <button
                            type="button"
                            onClick={() => setShowLongContentHintModal(false)}
                            className="rounded-lg bg-[#4A90E2] px-4 py-2 text-sm font-semibold text-white shadow-sm hover:bg-[#3A7BC8] focus:outline-none focus-visible:ring-2 focus-visible:ring-[#4A90E2] focus-visible:ring-offset-2 dark:focus-visible:ring-offset-[#2f2f2f]"
                          >
                            Entendido
                          </button>
                        </div>
                      </div>
                    </div>
                  )}
                  <div
                    className={`mx-auto w-full max-w-md flex flex-col gap-4 p-4 sm:p-5 ${dashboardControlMainCardClassName}`}
                  >
                    <div>
                      <h2 className="text-lg font-bold text-[#333] dark:text-gray-100">
                        Modo control
                      </h2>
                      <p className="mt-1 text-xs text-[#666] dark:text-gray-400">
                        Mismo usuario admin que la TV · Flechas o deslizar para cambiar de sección
                      </p>
                      {isSedeMaestra && (
                        <label className="mt-3 inline-flex w-full items-center justify-between gap-2 rounded-lg border border-gray-200 bg-white/70 px-3 py-2 text-sm text-[#333] dark:border-gray-600 dark:bg-[#2a2a2a] dark:text-gray-200 sm:text-base">
                          <span className="font-medium whitespace-nowrap">WOD del día</span>
                          <input
                            type="date"
                            value={
                              selectedWodDate.getFullYear() +
                              '-' +
                              String(selectedWodDate.getMonth() + 1).padStart(2, '0') +
                              '-' +
                              String(selectedWodDate.getDate()).padStart(2, '0')
                            }
                            onChange={(e) => {
                              const val = e.target.value
                              if (val) {
                                const d = new Date(`${val}T12:00:00`)
                                d.setHours(0, 0, 0, 0)
                                setSelectedWodDate(d)
                              }
                            }}
                            className="rounded-md border border-[#d0d0d0] bg-white px-2 py-1 text-sm text-[#333] focus:outline-none focus:ring-2 focus:ring-[#4A90E2] dark:border-gray-500 dark:bg-[#2a2a2a] dark:text-gray-200 sm:text-base"
                          />
                        </label>
                      )}
                      <div className="mt-4 rounded-xl border border-gray-200 dark:border-gray-600 bg-[#f0f4f8] dark:bg-[#2a2a2a]">
                        {len === 0 ? (
                          <p className="px-4 py-8 text-center text-sm text-[#666] dark:text-gray-400">
                            Sin secciones en este WOD
                          </p>
                        ) : len === 1 ? (
                          <div className="flex min-h-[5.5rem] items-center justify-center px-4 py-6">
                            <p className="text-center text-base font-bold uppercase tracking-wide text-[#333] dark:text-gray-100 sm:text-lg">
                              {controlNameSlideEntries[0]?.slideSection.label}
                            </p>
                          </div>
                        ) : (
                          <>
                            <div className="flex min-h-[5.5rem] items-stretch gap-1 px-1 py-1 sm:min-h-[5.5rem] sm:gap-1.5 sm:px-1.5">
                              <button
                                type="button"
                                onClick={goPrev}
                                disabled={!useInfinite}
                                className={`flex w-12 shrink-0 items-center justify-center self-stretch sm:w-14 md:w-16 ${carouselArrowButtonSurfaceClassName} disabled:pointer-events-none disabled:opacity-35`}
                                aria-label="Sección anterior"
                              >
                                <svg
                                  className={carouselArrowIconClassNameControl}
                                  viewBox="0 0 24 24"
                                  fill="none"
                                  stroke="currentColor"
                                  strokeWidth="2.5"
                                  strokeLinecap="round"
                                  strokeLinejoin="round"
                                  aria-hidden
                                >
                                  <polyline points="15 18 9 12 15 6" />
                                </svg>
                              </button>
                              <section
                                ref={controlNamesStripRef}
                                onScroll={handleControlNamesScroll}
                                className="min-w-0 flex-1 touch-pan-x snap-x snap-mandatory overflow-x-auto overscroll-x-contain scroll-smooth [-ms-overflow-style:none] [scrollbar-width:none] [&::-webkit-scrollbar]:hidden"
                                aria-roledescription="Carrusel"
                                aria-label="Secciones del WOD. Flechas o deslizar para cambiar."
                              >
                                <div className="flex min-h-[5rem]">
                                  {controlNameSlideEntries.map(
                                    ({ slideSection: s, renderKey }, idx) => (
                                      <div
                                        key={renderKey}
                                        className="flex w-full min-w-full shrink-0 snap-center items-center justify-center px-2 py-4 sm:px-4 sm:py-6"
                                      >
                                        <p
                                          className="text-center text-base font-bold uppercase tracking-wide text-[#333] dark:text-gray-100 sm:text-lg"
                                          aria-current={
                                            idx === controlStripLogicalIndex ? 'true' : undefined
                                          }
                                        >
                                          {s.label}
                                        </p>
                                      </div>
                                    )
                                  )}
                                </div>
                              </section>
                              <button
                                type="button"
                                onClick={goNext}
                                disabled={!useInfinite}
                                className={`flex w-12 shrink-0 items-center justify-center self-stretch sm:w-14 md:w-16 ${carouselArrowButtonSurfaceClassName} disabled:pointer-events-none disabled:opacity-35`}
                                aria-label="Sección siguiente"
                              >
                                <svg
                                  className={carouselArrowIconClassNameControl}
                                  viewBox="0 0 24 24"
                                  fill="none"
                                  stroke="currentColor"
                                  strokeWidth="2.5"
                                  strokeLinecap="round"
                                  strokeLinejoin="round"
                                  aria-hidden
                                >
                                  <polyline points="9 18 15 12 9 6" />
                                </svg>
                              </button>
                            </div>
                            <p className="pb-2 text-center text-xs tabular-nums text-[#666] dark:text-gray-400">
                              {controlStripLogicalIndex + 1} / {len}
                            </p>
                          </>
                        )}
                      </div>
                    </div>
                    {canToggleFunctionalMetcon && (
                      <FunctionalMetconToggleButton
                        expanded={showFunctionalMetcon}
                        onToggle={() => setShowFunctionalMetcon((open) => !open)}
                        className="self-center"
                      />
                    )}
                    <details className="group rounded-xl border border-gray-200 dark:border-gray-600 bg-white/50 dark:bg-[#353535]/80 open:border-[#4A90E2]/40 dark:open:border-[#60a5fa]/35">
                      <summary className="flex cursor-pointer list-none items-center justify-between gap-3 rounded-xl px-4 py-4 text-base font-semibold text-[#333] dark:text-gray-200 [&::-webkit-details-marker]:hidden">
                        <span>Parámetros de pantalla</span>
                        <svg
                          className="h-7 w-7 shrink-0 text-[#4A90E2] transition-transform duration-200 group-open:rotate-180 dark:text-[#60a5fa]"
                          viewBox="0 0 24 24"
                          fill="none"
                          stroke="currentColor"
                          strokeWidth="2"
                          strokeLinecap="round"
                          strokeLinejoin="round"
                          aria-hidden
                        >
                          <polyline points="6 9 12 15 18 9" />
                        </svg>
                      </summary>
                      <div className="flex flex-col gap-4 border-t border-gray-200 px-2 pb-4 pt-3 dark:border-gray-600">
                        <fieldset className="flex flex-col gap-3 rounded-xl border border-gray-200 dark:border-gray-600 px-3 py-3 sm:px-4 sm:py-4">
                          <legend className="px-1 text-base font-semibold text-[#333] dark:text-gray-200">
                            Tamaño tarjetas
                          </legend>
                          <div className="flex items-center justify-between gap-3">
                            <button
                              type="button"
                              onClick={() =>
                                setCardScale((v) =>
                                  Math.max(
                                    CARD_SCALE_MIN,
                                    Math.round((v - CARD_SCALE_STEP) * 100) / 100
                                  )
                                )
                              }
                              className="flex h-14 w-14 shrink-0 items-center justify-center rounded-xl bg-[#4A90E2] text-2xl font-bold text-white active:scale-[0.98] sm:h-16 sm:w-16"
                              aria-label="Reducir tamaño de tarjetas"
                            >
                              −
                            </button>
                            <span className="tabular-nums text-xl font-semibold text-[#4A90E2] dark:text-[#60a5fa]">
                              {cardScale.toFixed(2)}
                            </span>
                            <button
                              type="button"
                              onClick={() =>
                                setCardScale((v) =>
                                  Math.min(
                                    CARD_SCALE_MAX,
                                    Math.round((v + CARD_SCALE_STEP) * 100) / 100
                                  )
                                )
                              }
                              className="flex h-14 w-14 shrink-0 items-center justify-center rounded-xl bg-[#4A90E2] text-2xl font-bold text-white active:scale-[0.98] sm:h-16 sm:w-16"
                              aria-label="Aumentar tamaño de tarjetas"
                            >
                              +
                            </button>
                          </div>
                        </fieldset>
                        <fieldset className="flex flex-col gap-3 rounded-xl border border-gray-200 dark:border-gray-600 px-3 py-3 sm:px-4 sm:py-4">
                          <legend className="px-1 text-base font-semibold text-[#333] dark:text-gray-200">
                            Interlineado
                          </legend>
                          <div className="flex items-center justify-between gap-3">
                            <button
                              type="button"
                              onClick={() =>
                                setLineHeightList((v) =>
                                  Math.max(
                                    LINE_HEIGHT_MIN,
                                    Math.round((v - LINE_HEIGHT_STEP) * 10) / 10
                                  )
                                )
                              }
                              className="flex h-14 w-14 shrink-0 items-center justify-center rounded-xl bg-[#4A90E2] text-2xl font-bold text-white active:scale-[0.98] sm:h-16 sm:w-16"
                              aria-label="Reducir interlineado"
                            >
                              −
                            </button>
                            <span className="tabular-nums text-xl font-semibold text-[#4A90E2] dark:text-[#60a5fa]">
                              {lineHeightList.toFixed(1)}
                            </span>
                            <button
                              type="button"
                              onClick={() =>
                                setLineHeightList((v) =>
                                  Math.min(
                                    LINE_HEIGHT_MAX,
                                    Math.round((v + LINE_HEIGHT_STEP) * 10) / 10
                                  )
                                )
                              }
                              className="flex h-14 w-14 shrink-0 items-center justify-center rounded-xl bg-[#4A90E2] text-2xl font-bold text-white active:scale-[0.98] sm:h-16 sm:w-16"
                              aria-label="Aumentar interlineado"
                            >
                              +
                            </button>
                          </div>
                        </fieldset>
                        <fieldset className="flex flex-col gap-3 rounded-xl border border-gray-200 dark:border-gray-600 px-3 py-3 sm:px-4 sm:py-4">
                          <legend className="px-1 text-base font-semibold text-[#333] dark:text-gray-200">
                            Tamaño fuente
                          </legend>
                          <div className="flex items-center justify-between gap-3">
                            <button
                              type="button"
                              onClick={() =>
                                setFontSizeScale((v) =>
                                  Math.max(
                                    FONT_SIZE_MIN,
                                    Math.round((v - FONT_SIZE_STEP) * 1000) / 1000
                                  )
                                )
                              }
                              className="flex h-14 w-14 shrink-0 items-center justify-center rounded-xl bg-[#4A90E2] text-2xl font-bold text-white active:scale-[0.98] sm:h-16 sm:w-16"
                              aria-label="Reducir tamaño de fuente"
                            >
                              −
                            </button>
                            <span className="tabular-nums text-xl font-semibold text-[#4A90E2] dark:text-[#60a5fa]">
                              {fontSizeScale.toFixed(2)}
                            </span>
                            <button
                              type="button"
                              onClick={() =>
                                setFontSizeScale((v) =>
                                  Math.min(
                                    FONT_SIZE_MAX,
                                    Math.round((v + FONT_SIZE_STEP) * 1000) / 1000
                                  )
                                )
                              }
                              className="flex h-14 w-14 shrink-0 items-center justify-center rounded-xl bg-[#4A90E2] text-2xl font-bold text-white active:scale-[0.98] sm:h-16 sm:w-16"
                              aria-label="Aumentar tamaño de fuente"
                            >
                              +
                            </button>
                          </div>
                        </fieldset>
                        <fieldset
                          className={`flex flex-col gap-3 rounded-xl border border-blue-200 dark:border-blue-800 px-3 py-3 sm:px-4 sm:py-4 ${hasLongMetconOrStrengthSections ? '' : 'hidden'}`}
                        >
                          <legend className="px-1 text-base font-semibold text-[#333] dark:text-gray-200">
                            Tarjetas largas Met/Str
                          </legend>
                          <div className="flex items-center justify-between gap-3">
                            <button
                              type="button"
                              onClick={() =>
                                setDenseCardScale((v) =>
                                  Math.max(
                                    CARD_SCALE_MIN,
                                    Math.round((v - CARD_SCALE_STEP) * 100) / 100
                                  )
                                )
                              }
                              className="flex h-14 w-14 shrink-0 items-center justify-center rounded-xl bg-[#4A90E2] text-2xl font-bold text-white active:scale-[0.98] sm:h-16 sm:w-16"
                              aria-label="Reducir tamaño de tarjetas largas"
                            >
                              −
                            </button>
                            <span className="tabular-nums text-xl font-semibold text-[#4A90E2] dark:text-[#60a5fa]">
                              {denseCardScale.toFixed(2)}
                            </span>
                            <button
                              type="button"
                              onClick={() =>
                                setDenseCardScale((v) =>
                                  Math.min(
                                    CARD_SCALE_MAX,
                                    Math.round((v + CARD_SCALE_STEP) * 100) / 100
                                  )
                                )
                              }
                              className="flex h-14 w-14 shrink-0 items-center justify-center rounded-xl bg-[#4A90E2] text-2xl font-bold text-white active:scale-[0.98] sm:h-16 sm:w-16"
                              aria-label="Aumentar tamaño de tarjetas largas"
                            >
                              +
                            </button>
                          </div>
                        </fieldset>
                        <fieldset
                          className={`flex flex-col gap-3 rounded-xl border border-blue-200 dark:border-blue-800 px-3 py-3 sm:px-4 sm:py-4 ${hasLongMetconOrStrengthSections ? '' : 'hidden'}`}
                        >
                          <legend className="px-1 text-base font-semibold text-[#333] dark:text-gray-200">
                            Interlineado largas Met/Str
                          </legend>
                          <div className="flex items-center justify-between gap-3">
                            <button
                              type="button"
                              onClick={() =>
                                setDenseLineHeight((v) =>
                                  Math.max(
                                    LINE_HEIGHT_MIN,
                                    Math.round((v - LINE_HEIGHT_STEP) * 10) / 10
                                  )
                                )
                              }
                              className="flex h-14 w-14 shrink-0 items-center justify-center rounded-xl bg-[#4A90E2] text-2xl font-bold text-white active:scale-[0.98] sm:h-16 sm:w-16"
                              aria-label="Reducir interlineado largas"
                            >
                              −
                            </button>
                            <span className="tabular-nums text-xl font-semibold text-[#4A90E2] dark:text-[#60a5fa]">
                              {denseLineHeight.toFixed(1)}
                            </span>
                            <button
                              type="button"
                              onClick={() =>
                                setDenseLineHeight((v) =>
                                  Math.min(
                                    LINE_HEIGHT_MAX,
                                    Math.round((v + LINE_HEIGHT_STEP) * 10) / 10
                                  )
                                )
                              }
                              className="flex h-14 w-14 shrink-0 items-center justify-center rounded-xl bg-[#4A90E2] text-2xl font-bold text-white active:scale-[0.98] sm:h-16 sm:w-16"
                              aria-label="Aumentar interlineado largas"
                            >
                              +
                            </button>
                          </div>
                        </fieldset>
                        <fieldset
                          className={`flex flex-col gap-3 rounded-xl border border-blue-200 dark:border-blue-800 px-3 py-3 sm:px-4 sm:py-4 ${hasLongMetconOrStrengthSections ? '' : 'hidden'}`}
                        >
                          <legend className="px-1 text-base font-semibold text-[#333] dark:text-gray-200">
                            Fuente largas Met/Str
                          </legend>
                          <div className="flex items-center justify-between gap-3">
                            <button
                              type="button"
                              onClick={() =>
                                setDenseFontSize((v) =>
                                  Math.max(
                                    FONT_SIZE_MIN,
                                    Math.round((v - FONT_SIZE_STEP) * 1000) / 1000
                                  )
                                )
                              }
                              className="flex h-14 w-14 shrink-0 items-center justify-center rounded-xl bg-[#4A90E2] text-2xl font-bold text-white active:scale-[0.98] sm:h-16 sm:w-16"
                              aria-label="Reducir tamaño de fuente largas"
                            >
                              −
                            </button>
                            <span className="tabular-nums text-xl font-semibold text-[#4A90E2] dark:text-[#60a5fa]">
                              {denseFontSize.toFixed(2)}
                            </span>
                            <button
                              type="button"
                              onClick={() =>
                                setDenseFontSize((v) =>
                                  Math.min(
                                    FONT_SIZE_MAX,
                                    Math.round((v + FONT_SIZE_STEP) * 1000) / 1000
                                  )
                                )
                              }
                              className="flex h-14 w-14 shrink-0 items-center justify-center rounded-xl bg-[#4A90E2] text-2xl font-bold text-white active:scale-[0.98] sm:h-16 sm:w-16"
                              aria-label="Aumentar tamaño de fuente largas"
                            >
                              +
                            </button>
                          </div>
                        </fieldset>
                      </div>
                    </details>
                  </div>
                </div>
              )}
              {displayMode === 'tv' && (
                <div className="absolute inset-0 flex min-h-0 flex-col items-stretch overflow-hidden p-1 sm:p-[0.3rem]">
                  {noWodForSelectedDate && (
                    <div className="bg-[#fff3cd] dark:bg-amber-900/30 text-[#856404] dark:text-amber-200 p-4 sm:p-6 md:p-8 rounded-lg max-w-lg text-center text-sm sm:text-base md:text-xl lg:text-2xl">
                      No hay WOD para la fecha seleccionada. Elige otro día.
                    </div>
                  )}
                  {showFallbackMessage && !noWodForSelectedDate && (
                    <div className="bg-[#fff3cd] dark:bg-amber-900/30 text-[#856404] dark:text-amber-200 p-2 sm:p-3 md:p-4 rounded-lg mb-2 sm:mb-3 md:mb-4 text-center text-xs sm:text-sm md:text-xl lg:text-3xl">
                      ⚠️ No hay WOD programado para hoy.{' '}
                      {wods.length > 1
                        ? 'Mostrando WODs recientes.'
                        : 'Mostrando el WOD más reciente.'}
                    </div>
                  )}
                  {currentWod && !noWodForSelectedDate && (
                    <div className="bg-white rounded-lg border border-[#c4c4c4] p-3 sm:p-4 md:p-6 mb-3 sm:mb-4 md:mb-6 hidden">
                      <h2 className="font-bold text-2xl sm:text-4xl md:text-6xl lg:text-9xl text-[#333] mb-1 sm:mb-2">
                        {currentWod.title || 'WOD'}
                      </h2>
                      {currentWod.description && (
                        <p className="text-[#666] text-xl sm:text-3xl md:text-5xl lg:text-8xl leading-relaxed m-0">
                          {currentWod.description}
                        </p>
                      )}
                    </div>
                  )}
                  {!noWodForSelectedDate && activePhaseLabel && (
                    <header className="relative z-20 flex w-full shrink-0 flex-col items-center justify-center px-3 pt-1 pb-0.5 sm:px-4 sm:pt-2 sm:pb-1 md:px-6 md:pt-3 md:pb-1.5">
                      <NeonOutlineHeader
                        label={activeHeading?.title ?? activePhaseLabel}
                        size={activeHeading ? 'long' : 'section'}
                        uppercase={!activeHeading}
                      />
                      {activeHeading && <SectionHeadingSubtitle heading={activeHeading} />}
                    </header>
                  )}
                  {!noWodForSelectedDate && (
                    <section
                      className="relative flex min-h-0 flex-1 flex-col overflow-hidden w-full max-w-9xl mx-auto"
                      aria-roledescription="carrusel"
                      aria-label="Carrusel de secciones del WOD del día"
                    >
                      {useInfinite && (
                        <>
                          <button
                            type="button"
                            onClick={goPrev}
                            className={`absolute left-1 top-1/2 z-10 flex h-56 w-28 -translate-y-1/2 items-center justify-center sm:left-2 sm:h-64 sm:w-32 md:h-80 md:w-40 ${carouselArrowButtonSurfaceClassName} ${
                              showControls ? 'opacity-100' : 'pointer-events-none opacity-0'
                            }`}
                            aria-label="Sección anterior"
                          >
                            <svg
                              className={carouselArrowIconClassNameTv}
                              viewBox="0 0 24 24"
                              fill="none"
                              stroke="currentColor"
                              strokeWidth="2.5"
                              strokeLinecap="round"
                              strokeLinejoin="round"
                              aria-hidden
                            >
                              <polyline points="15 18 9 12 15 6" />
                            </svg>
                          </button>
                          <button
                            type="button"
                            onClick={goNext}
                            className={`absolute right-1 top-1/2 z-10 flex h-56 w-28 -translate-y-1/2 items-center justify-center sm:right-2 sm:h-64 sm:w-32 md:h-80 md:w-40 ${carouselArrowButtonSurfaceClassName} ${
                              showControls ? 'opacity-100' : 'pointer-events-none opacity-0'
                            }`}
                            aria-label="Sección siguiente"
                          >
                            <svg
                              className={carouselArrowIconClassNameTv}
                              viewBox="0 0 24 24"
                              fill="none"
                              stroke="currentColor"
                              strokeWidth="2.5"
                              strokeLinecap="round"
                              strokeLinejoin="round"
                              aria-hidden
                            >
                              <polyline points="9 18 15 12 9 6" />
                            </svg>
                          </button>
                        </>
                      )}
                      <div className="relative h-full min-h-0 w-full flex-1">
                        {slidesToRender.map((slideSection, index) => {
                          const isActive = index === currentIndex
                          // Renderizar slide actual y slides adyacentes para fade suave
                          const shouldRender =
                            !useInfinite ||
                            index === currentIndex ||
                            Math.abs(index - currentIndex) === 1 ||
                            (currentIndex === 0 && index === len - 1) ||
                            (currentIndex === len - 1 && index === 0)
                          if (!shouldRender) return null
                          if (slideSection.type === 'triple-crossfit') {
                            const tvLayout = resolveTvSlideDensityLayout(
                              slideSection,
                              lineHeightList,
                              fontSizeScale,
                              cardScale,
                              denseLineHeight,
                              denseFontSize,
                              denseCardScale
                            )
                            return (
                              <section
                                key={slideSection.renderKey}
                                className="absolute inset-0 min-h-0 min-w-0 h-full px-2 sm:px-3 md:px-4 flex items-center justify-center transition-opacity duration-700 ease-in-out"
                                style={{
                                  opacity: isActive ? 1 : 0,
                                  pointerEvents: isActive ? 'auto' : 'none',
                                }}
                                aria-label={
                                  useInfinite ? `Sección ${(index % len) + 1} de ${len}` : undefined
                                }
                                aria-hidden={!isActive}
                              >
                                <div
                                  className="flex max-h-full min-h-0 w-full max-w-[98%] flex-1 flex-col items-center justify-center overflow-y-auto [&::-webkit-scrollbar]:hidden py-1 sm:py-2"
                                  style={{
                                    width: `${clamp(100 / tvLayout.cardScale, 70, 140)}%`,
                                    transform: `scale(${tvLayout.cardScale})`,
                                    transformOrigin: 'center center',
                                    scrollbarWidth: 'none',
                                    msOverflowStyle: 'none',
                                  }}
                                >
                                  <TripleCrossfitSectionSlide
                                    columns={slideSection.columns}
                                    lineHeight={tvLayout.lineHeight}
                                    fontSize={tvLayout.fontSize}
                                    className="w-full shrink-0"
                                  />
                                </div>
                              </section>
                            )
                          }
                          if (slideSection.type === 'dual-section') {
                            const tvLayout = resolveTvSlideDensityLayout(
                              slideSection,
                              lineHeightList,
                              fontSizeScale,
                              cardScale,
                              denseLineHeight,
                              denseFontSize,
                              denseCardScale,
                              isMetconPhaseLabel(slideSection.label) && !showFunctionalMetcon
                            )
                            return (
                              <section
                                key={slideSection.renderKey}
                                className="absolute inset-0 min-h-0 min-w-0 h-full px-2 sm:px-3 md:px-4 flex items-center justify-center transition-opacity duration-700 ease-in-out"
                                style={{
                                  opacity: isActive ? 1 : 0,
                                  pointerEvents: isActive ? 'auto' : 'none',
                                }}
                                aria-label={
                                  useInfinite ? `Sección ${(index % len) + 1} de ${len}` : undefined
                                }
                                aria-hidden={!isActive}
                              >
                                <div
                                  className="flex max-h-full min-h-0 w-full max-w-[98%] flex-1 flex-col items-center justify-center overflow-y-auto [&::-webkit-scrollbar]:hidden py-1 sm:py-2"
                                  style={{
                                    width: `${clamp(100 / tvLayout.cardScale, 70, 140)}%`,
                                    // Compensa la escala para usar todo el alto y no cortar filas.
                                    maxHeight: slideSection.heading ? `${100 / tvLayout.cardScale}%` : undefined,
                                    transform: `scale(${tvLayout.cardScale})`,
                                    transformOrigin: 'center center',
                                    scrollbarWidth: 'none',
                                    msOverflowStyle: 'none',
                                  }}
                                >
                                  <DashboardThemeContext.Provider
                                    value={slideSection.heading ? NEW_YEARS_EVE_METCON_THEME : dashboardTheme}
                                  >
                                    <DualSectionSlide
                                      label={slideSection.label}
                                      crossfitLines={slideSection.crossfitLines}
                                      functionalLines={slideSection.functionalLines}
                                      lineHeight={tvLayout.lineHeight}
                                      fontSize={tvLayout.fontSize}
                                      hideSectionHeader
                                      collapsibleFunctional={isMetconPhaseLabel(slideSection.label)}
                                      showFunctional={showFunctionalMetcon}
                                      className="w-full shrink-0"
                                    />
                                  </DashboardThemeContext.Provider>
                                </div>
                              </section>
                            )
                          }

                          const isMetcon = isMetconPhaseLabel(slideSection.label)
                          const isFuerza = slideSection.label === 'STRENGTH'
                          const metconCards =
                            isMetcon && slideSection.type === 'section'
                              ? (() => {
                                  const items = slideSection.lines
                                    .map((l) => l.trim().replace(/^[•-]\s*/, ''))
                                    .filter(Boolean)
                                  if (items.length === 0) return null
                                  const firstLine = items[0]
                                  // Si la primera línea contiene "round" se muestra una sola card con ancho reducido
                                  if (firstLine.toLowerCase().includes('round')) return null
                                  const restLines = items.slice(1)
                                  const blocksFromRest = buildBlocks(restLines)
                                  const blocksFromAll = buildBlocks(items)
                                  const hasEnduranceBlock = blocksFromAll.some(
                                    (b) => b.title === BLOCK_TITLE_ENDURANCE
                                  )
                                  if (hasEnduranceBlock) {
                                    const enduranceBlock = blocksFromAll.find(
                                      (b) => b.title === BLOCK_TITLE_ENDURANCE
                                    )
                                    const lines = enduranceBlock ? enduranceBlock.lines : items
                                    return [
                                      {
                                        label: slideSection.label,
                                        lines,
                                        layout: 'endurance' as const,
                                      },
                                    ]
                                  }
                                  const blocks = blocksFromRest
                                  if (blocks.length === 0) return null
                                  if (blocks.length === 1) {
                                    const b = blocks[0]
                                    // Evita duplicar "Crossfit" en dual cuando METCON solo trae una descripción
                                    // (functionalDescription null): en ese caso se renderiza como una sola columna.
                                    if (b.title == null) return null
                                    const mid = Math.ceil(b.lines.length / 2)
                                    const titleLine =
                                      b.title === 'Sollte funcional'
                                        ? ['Sollte funcional:']
                                        : b.title === 'Accesorios:'
                                          ? ['Accesorios:']
                                          : []
                                    return [
                                      {
                                        label: slideSection.label,
                                        lines: [firstLine, ...titleLine, ...b.lines.slice(0, mid)],
                                      },
                                      {
                                        label: slideSection.label,
                                        lines: [firstLine, ...titleLine, ...b.lines.slice(mid)],
                                      },
                                    ]
                                  }
                                  const mid = Math.ceil(blocks.length / 2)
                                  return [
                                    {
                                      label: slideSection.label,
                                      lines: [firstLine, ...blocksToLines(blocks.slice(0, mid))],
                                    },
                                    {
                                      label: slideSection.label,
                                      lines: [firstLine, ...blocksToLines(blocks.slice(mid))],
                                    },
                                  ]
                                })()
                              : null
                          const fuerzaCards =
                            isFuerza && slideSection.type === 'section'
                              ? (() => {
                                  const items = slideSection.lines
                                    .map((l) => l.trim().replace(/^[•-]\s*/, ''))
                                    .filter(Boolean)
                                  if (items.length === 0) return null
                                  const firstLine = items[0]
                                  // Si el título contiene "Fortalecimiento:" se muestra una sola card con todo el contenido
                                  if (firstLine.includes('Fortalecimiento:')) return null
                                  const restLines = items.slice(1)
                                  const blocks = buildBlocks(restLines)
                                  const crossfitBlock = blocks.find(
                                    (b) => b.title === 'Crossfit' || b.title === null
                                  )
                                  const sollteBlock = blocks.find(
                                    (b) => b.title === 'Sollte funcional'
                                  )
                                  return [
                                    {
                                      label: slideSection.label,
                                      lines: [firstLine, ...(crossfitBlock?.lines ?? [])],
                                    },
                                    {
                                      label: slideSection.label,
                                      lines: ['Sollte Funcional', ...(sollteBlock?.lines ?? [])],
                                    },
                                  ]
                                })()
                              : null
                          const twoCards =
                            metconCards && metconCards.length === 2
                              ? metconCards
                              : fuerzaCards && fuerzaCards.length === 2
                                ? fuerzaCards
                                : null
                          const singleEnduranceCard =
                            metconCards?.length === 1 &&
                            'layout' in metconCards[0] &&
                            metconCards[0].layout === 'endurance'
                              ? metconCards[0]
                              : null
                          const isFuerzaFortalecimientoSingle =
                            isFuerza &&
                            slideSection.type === 'section' &&
                            slideSection.lines[0]?.trim().includes('Fortalecimiento:')
                          const isMetconRoundSingle =
                            isMetcon &&
                            slideSection.type === 'section' &&
                            slideSection.lines[0]?.trim().toLowerCase().includes('round')
                          return (
                            <section
                              key={slideSection.renderKey}
                              className="absolute inset-0 min-h-0 min-w-0 h-full px-2 sm:px-3 md:px-4 flex items-center justify-center transition-opacity duration-700 ease-in-out"
                              style={{
                                opacity: isActive ? 1 : 0,
                                pointerEvents: isActive ? 'auto' : 'none',
                              }}
                              aria-label={
                                useInfinite ? `Sección ${(index % len) + 1} de ${len}` : undefined
                              }
                              aria-hidden={!isActive}
                            >
                              {(() => {
                                const tvLayout = resolveTvSlideDensityLayout(
                                  slideSection,
                                  lineHeightList,
                                  fontSizeScale,
                                  cardScale,
                                  denseLineHeight,
                                  denseFontSize,
                                  denseCardScale
                                )
                                const singleCardWidth = getCardWidthPercent({
                                  cardScale: tvLayout.cardScale,
                                  lineHeight: tvLayout.lineHeight,
                                  fontSizeScale: tvLayout.fontSize,
                                  dual: false,
                                })
                                const dualCardWidth = getCardWidthPercent({
                                  cardScale: tvLayout.cardScale,
                                  lineHeight: tvLayout.lineHeight,
                                  fontSizeScale: tvLayout.fontSize,
                                  dual: true,
                                })
                                const dynamicGapPx = clamp(5 * tvLayout.cardScale, 3, 12)

                                return (
                                  <div
                                    className="flex max-h-full min-h-0 w-full max-w-[98%] flex-1 flex-col items-center justify-center overflow-y-auto [&::-webkit-scrollbar]:hidden py-1 sm:py-2"
                                    style={{
                                      width: `${clamp(100 / tvLayout.cardScale, 70, 140)}%`,
                                      // Compensa la escala para usar todo el alto y no cortar filas.
                                      maxHeight: slideSection.heading ? `${100 / tvLayout.cardScale}%` : undefined,
                                      transform: `scale(${tvLayout.cardScale})`,
                                      transformOrigin: 'center center',
                                      scrollbarWidth: 'none',
                                      msOverflowStyle: 'none',
                                    }}
                                  >
                                    <DashboardThemeContext.Provider
                                      value={slideSection.heading ? NEW_YEARS_EVE_METCON_THEME : dashboardTheme}
                                    >
                                      {singleEnduranceCard ? (
                                        <div
                                          className="mx-auto flex w-full shrink-0 flex-col"
                                          style={{ maxWidth: `${dualCardWidth}%` }}
                                        >
                                          <SectionSlide
                                            label={singleEnduranceCard.label}
                                            lines={singleEnduranceCard.lines}
                                            lineHeight={tvLayout.lineHeight}
                                            fontSize={tvLayout.fontSize}
                                            hideVerticalLabel
                                            className="w-full shrink-0"
                                          />
                                        </div>
                                      ) : twoCards ? (
                                        <div
                                          className="ml-0 mr-auto flex w-full min-h-0 max-w-full shrink-0 flex-col gap-2 sm:gap-2.5"
                                          style={{ maxWidth: `${dualCardWidth}%` }}
                                        >
                                          <div
                                            className="flex min-h-0 w-full flex-1 items-stretch"
                                            style={{ gap: `${dynamicGapPx}px` }}
                                          >
                                            {twoCards.map((card) => (
                                              <div
                                                key={`${card.label}-${card.lines.join('|')}`}
                                                className="flex min-h-0 min-w-0 flex-1 flex-col self-stretch"
                                              >
                                                <SectionSlide
                                                  label={card.label}
                                                  lines={card.lines}
                                                  lineHeight={tvLayout.lineHeight}
                                                  fontSize={tvLayout.fontSize}
                                                  hideVerticalLabel
                                                  className="mx-0 h-full min-h-0 w-full min-w-0 max-w-none flex-1 self-stretch"
                                                />
                                              </div>
                                            ))}
                                          </div>
                                        </div>
                                      ) : isFuerzaFortalecimientoSingle || isMetconRoundSingle ? (
                                        <div
                                          className="mx-auto flex w-full shrink-0 flex-col sm:max-w-4xl"
                                          style={{ maxWidth: `${singleCardWidth}%` }}
                                        >
                                          <SectionSlide
                                            label={slideSection.label}
                                            lines={
                                              slideSection.type === 'section' &&
                                              isMetconRoundSingle &&
                                              slideSection.lines[0]?.trim() === 'Crossfit'
                                                ? slideSection.lines.slice(1)
                                                : slideSection.type === 'section'
                                                  ? slideSection.lines
                                                  : []
                                            }
                                            lineHeight={tvLayout.lineHeight}
                                            fontSize={tvLayout.fontSize}
                                            hideVerticalLabel
                                            className="w-full shrink-0"
                                          />
                                        </div>
                                      ) : slideSection.type === 'section' ? (
                                        <SectionSlide
                                          label={slideSection.label}
                                          lines={slideSection.lines}
                                          lineHeight={tvLayout.lineHeight}
                                          fontSize={tvLayout.fontSize}
                                          hideVerticalLabel
                                          className="w-full shrink-0"
                                        />
                                      ) : null}
                                    </DashboardThemeContext.Provider>
                                  </div>
                                )
                              })()}
                            </section>
                          )
                        })}
                      </div>
                    </section>
                  )}
                </div>
              )}
            </>
          )}
        </main>
      </div>

      {sessionUid ? (
        <aside
          aria-live="polite"
          aria-label="Dispositivos en la sesión de control"
          className={`pointer-events-none fixed left-3 z-[55] max-w-[min(18rem,calc(100vw-1.5rem))] rounded-xl border border-gray-600/90 bg-[#2a2a2a]/95 px-3 py-2 text-left shadow-lg shadow-black/40 backdrop-blur-md transition-opacity duration-300 ${
            controlsVisible ? 'opacity-100' : 'opacity-0'
          } ${
            displayMode === 'tv' && showControls
              ? canToggleFunctionalMetcon
                ? 'bottom-44 sm:bottom-48'
                : 'bottom-28 sm:bottom-32'
              : canToggleFunctionalMetcon
                ? 'bottom-20 sm:bottom-24'
                : 'bottom-3 sm:bottom-4'
          }`}
        >
          <p className="text-[11px] font-semibold uppercase tracking-wide text-gray-400">
            Sesión en vivo
          </p>
          <p className="mt-0.5 text-sm font-bold tabular-nums text-gray-100">
            {sessionPresencePeers.length}{' '}
            {sessionPresencePeers.length === 1 ? 'dispositivo' : 'dispositivos'}
          </p>
          {sessionPresencePeers.length > 0 ? (
            <ul className="mt-1.5 space-y-1 border-t border-gray-600/80 pt-1.5 text-xs text-gray-300">
              {sessionPresencePeers.map((p) => (
                <li key={p.deviceId} className="flex flex-wrap items-baseline gap-x-1.5 gap-y-0">
                  <span className="font-medium text-gray-100">{p.label}</span>
                  <span className="text-gray-500">·</span>
                  <span className="text-gray-400">
                    {p.mode === 'tv' ? 'Modo TV' : 'Modo control'}
                  </span>
                </li>
              ))}
            </ul>
          ) : (
            <p className="mt-1 text-xs text-gray-500">Esperando señal…</p>
          )}
        </aside>
      ) : null}
      </div>
      </TitleFontClassContext.Provider>
    </DashboardThemeContext.Provider>
  )
}
