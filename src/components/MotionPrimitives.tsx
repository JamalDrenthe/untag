import React, { useCallback, useEffect, useRef, useState } from 'react'
import {
  AnimatePresence,
  motion,
  useMotionValue,
  useReducedMotion,
  useSpring,
  useTransform,
  type Transition,
  type Variants,
} from 'framer-motion'

export interface ResponsiveMotionState {
  isMobile: boolean
  isTablet: boolean
  isDesktop: boolean
  canHover: boolean
  reducedMotion: boolean
}

export const studioSpring: Transition = {
  type: 'spring',
  stiffness: 280,
  damping: 26,
  mass: 0.7,
}

export const snappySpring: Transition = {
  type: 'spring',
  stiffness: 380,
  damping: 30,
  mass: 0.6,
}

export const drawerSpring: Transition = {
  type: 'spring',
  stiffness: 340,
  damping: 34,
  mass: 0.8,
}

export function useResponsiveMotion(): ResponsiveMotionState {
  const prefersReduced = useReducedMotion()
  const [state, setState] = useState<{
    width: number
    canHover: boolean
  }>(() => ({
    width: typeof window !== 'undefined' ? window.innerWidth : 1024,
    canHover:
      typeof window !== 'undefined' && typeof window.matchMedia === 'function'
        ? window.matchMedia('(hover: hover) and (pointer: fine)').matches
        : false,
  }))

  useEffect(() => {
    if (typeof window === 'undefined') return

    const update = () => {
      const hoverMatch =
        typeof window.matchMedia === 'function'
          ? window.matchMedia('(hover: hover) and (pointer: fine)').matches
          : false
      setState({
        width: window.innerWidth,
        canHover: hoverMatch,
      })
    }

    update()
    window.addEventListener('resize', update, { passive: true })
    return () => window.removeEventListener('resize', update)
  }, [])

  const isMobile = state.width < 640
  const isTablet = state.width >= 640 && state.width < 1024
  const isDesktop = state.width >= 1024

  return {
    isMobile,
    isTablet,
    isDesktop,
    canHover: state.canHover,
    reducedMotion: Boolean(prefersReduced),
  }
}

interface RevealProps {
  children: React.ReactNode
  className?: string
  delay?: number
  yOffset?: number
  style?: React.CSSProperties
}

export function Reveal({ children, className = '', delay = 0, yOffset, style }: RevealProps) {
  const { isMobile, reducedMotion } = useResponsiveMotion()
  const distance = reducedMotion ? 0 : (yOffset ?? (isMobile ? 14 : 24))

  return (
    <motion.div
      initial={{ opacity: 0, y: distance }}
      whileInView={{ opacity: 1, y: 0 }}
      viewport={{ once: true, margin: isMobile ? '-30px' : '-70px' }}
      transition={
        reducedMotion
          ? { duration: 0.15 }
          : {
              ...studioSpring,
              delay,
            }
      }
      className={className}
      style={style}
    >
      {children}
    </motion.div>
  )
}

interface StaggerGroupProps {
  children: React.ReactNode
  className?: string
  stagger?: number
  delayChildren?: number
  inView?: boolean
}

export function StaggerGroup({
  children,
  className = '',
  stagger = 0.065,
  delayChildren = 0.04,
  inView = true,
}: StaggerGroupProps) {
  const { isMobile, reducedMotion } = useResponsiveMotion()

  const variants: Variants = {
    hidden: { opacity: 0 },
    visible: {
      opacity: 1,
      transition: {
        staggerChildren: reducedMotion ? 0 : isMobile ? stagger * 0.75 : stagger,
        delayChildren: reducedMotion ? 0 : delayChildren,
      },
    },
  }

  if (inView) {
    return (
      <motion.div
        variants={variants}
        initial="hidden"
        whileInView="visible"
        viewport={{ once: true, margin: isMobile ? '-24px' : '-60px' }}
        className={className}
      >
        {children}
      </motion.div>
    )
  }

  return (
    <motion.div variants={variants} initial="hidden" animate="visible" className={className}>
      {children}
    </motion.div>
  )
}

interface StaggerItemProps {
  children: React.ReactNode
  className?: string
  style?: React.CSSProperties
}

export function StaggerItem({ children, className = '', style }: StaggerItemProps) {
  const { isMobile, reducedMotion } = useResponsiveMotion()
  const y = reducedMotion ? 0 : isMobile ? 12 : 20

  const itemVariants: Variants = {
    hidden: { opacity: 0, y },
    visible: {
      opacity: 1,
      y: 0,
      transition: reducedMotion ? { duration: 0.15 } : studioSpring,
    },
  }

  return (
    <motion.div variants={itemVariants} className={className} style={style}>
      {children}
    </motion.div>
  )
}

interface TiltSurfaceProps {
  children: React.ReactNode
  className?: string
  maxTilt?: number
  onClick?: () => void
  style?: React.CSSProperties
}

/**
 * Responsive 3D Interactive Card:
 * - Fine pointer (desktop/trackpad): subtle 3D perspective tilt + moving specular sheen
 * - Touch / mobile / reduced-motion: zero tilt interference with scroll, clean tactile tap scale
 */
export function TiltSurface({
  children,
  className = '',
  maxTilt = 4.5,
  onClick,
  style,
}: TiltSurfaceProps) {
  const ref = useRef<HTMLDivElement>(null)
  const { canHover, reducedMotion } = useResponsiveMotion()
  const [hovered, setHovered] = useState(false)

  const mouseX = useMotionValue(0)
  const mouseY = useMotionValue(0)

  const springCfg = { stiffness: 240, damping: 24, mass: 0.5 }
  const smoothX = useSpring(mouseX, springCfg)
  const smoothY = useSpring(mouseY, springCfg)

  const rotateY = useTransform(smoothX, [-0.5, 0.5], [-maxTilt, maxTilt])
  const rotateX = useTransform(smoothY, [-0.5, 0.5], [maxTilt, -maxTilt])
  const glareX = useTransform(smoothX, [-0.5, 0.5], ['10%', '90%'])
  const glareY = useTransform(smoothY, [-0.5, 0.5], ['10%', '90%'])
  const glareBg = useTransform(
    [glareX, glareY],
    ([gx, gy]) =>
      `radial-gradient(circle 280px at ${gx} ${gy}, rgba(91, 224, 173, 0.10), transparent 72%)`,
  )

  const handleMouseMove = useCallback(
    (e: React.MouseEvent<HTMLDivElement>) => {
      if (!canHover || reducedMotion || !ref.current) return
      const rect = ref.current.getBoundingClientRect()
      mouseX.set((e.clientX - rect.left) / rect.width - 0.5)
      mouseY.set((e.clientY - rect.top) / rect.height - 0.5)
    },
    [canHover, reducedMotion, mouseX, mouseY],
  )

  const interactive3d = canHover && !reducedMotion

  return (
    <motion.div
      ref={ref}
      onClick={onClick}
      onMouseMove={interactive3d ? handleMouseMove : undefined}
      onMouseEnter={interactive3d ? () => setHovered(true) : undefined}
      onMouseLeave={
        interactive3d
          ? () => {
              setHovered(false)
              mouseX.set(0)
              mouseY.set(0)
            }
          : undefined
      }
      style={{
        ...style,
        rotateX: interactive3d ? rotateX : 0,
        rotateY: interactive3d ? rotateY : 0,
        transformPerspective: interactive3d ? 1000 : undefined,
      }}
      whileHover={interactive3d ? { y: -3 } : undefined}
      whileTap={onClick ? { scale: 0.985 } : undefined}
      transition={snappySpring}
      className={`tilt-surface ${className}`}
    >
      {interactive3d && (
        <motion.div
          aria-hidden="true"
          className="tilt-sheen"
          style={{
            opacity: hovered ? 1 : 0,
            background: glareBg,
          }}
        />
      )}
      {children}
    </motion.div>
  )
}

interface CollapsePanelProps {
  isOpen: boolean
  children: React.ReactNode
  className?: string
}

export function CollapsePanel({ isOpen, children, className = '' }: CollapsePanelProps) {
  const { reducedMotion } = useResponsiveMotion()

  return (
    <AnimatePresence initial={false}>
      {isOpen && (
        <motion.div
          initial={{ height: 0, opacity: 0 }}
          animate={{ height: 'auto', opacity: 1 }}
          exit={{ height: 0, opacity: 0 }}
          transition={
            reducedMotion
              ? { duration: 0.12 }
              : {
                  height: { type: 'spring', stiffness: 320, damping: 32 },
                  opacity: { duration: 0.2 },
                }
          }
          style={{ overflow: 'hidden' }}
          className={className}
        >
          {children}
        </motion.div>
      )}
    </AnimatePresence>
  )
}

interface SonicWaveBarsProps {
  active?: boolean
  bars?: number
  className?: string
}

export function SonicWaveBars({ active = true, bars = 5, className = '' }: SonicWaveBarsProps) {
  const { reducedMotion } = useResponsiveMotion()
  const heights = [0.45, 0.9, 0.65, 1, 0.55, 0.8, 0.5]

  return (
    <span className={`sonic-wave-bars ${className}`} aria-hidden="true">
      {Array.from({ length: bars }).map((_, idx) => {
        const peak = heights[idx % heights.length]
        return (
          <motion.span
            key={idx}
            className="sonic-wave-bar"
            animate={
              active && !reducedMotion
                ? {
                    scaleY: [0.3, peak, 0.4, peak * 0.85, 0.3],
                  }
                : { scaleY: 0.35 }
            }
            transition={
              active && !reducedMotion
                ? {
                    duration: 1.15 + (idx % 3) * 0.22,
                    repeat: Infinity,
                    ease: 'easeInOut',
                    delay: idx * 0.09,
                  }
                : { duration: 0.2 }
            }
          />
        )
      })}
    </span>
  )
}
