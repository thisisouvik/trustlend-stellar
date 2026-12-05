/**
 * lib/motion.ts
 *
 * Motion tokens derived from DESIGN.md & Utso Design Playbook:
 * - Exponential ease-out: cubic-bezier(0.16, 1, 0.3, 1)
 * - Damping 1.0 (zero overshoot) for readable UI & text
 * - Fast tactile UI feedback (150-200ms)
 * - Restraint: one intentional hero/action choreography rather than scattered fade-ups.
 */

import type { Transition, Variants } from "framer-motion";

export const EASE_OUT = [0.16, 1, 0.3, 1] as const;

export const springSnappy: Transition = { type: "spring", stiffness: 480, damping: 38, mass: 0.8 };
export const springSoft: Transition = { type: "spring", stiffness: 260, damping: 30 };

/** Crisp entrance for primary hero or dialog mount. */
export const fadeUp = {
  initial: { opacity: 0, y: 12 },
  animate: { opacity: 1, y: 0 },
  transition: { duration: 0.38, ease: EASE_OUT },
} as const;

/** Subtle settle without jarring bounce. */
export const revealOnScroll = {
  initial: { opacity: 0.92, y: 10 },
  whileInView: { opacity: 1, y: 0 },
  viewport: { once: true, margin: "-40px" },
  transition: { duration: 0.35, ease: EASE_OUT },
} as const;

/** Tight staggered telemetry rows (40ms cadence). */
export const stagger: Variants = {
  hidden: { opacity: 0.95 },
  show: { opacity: 1, transition: { staggerChildren: 0.04, delayChildren: 0.02 } },
};

export const staggerItem: Variants = {
  hidden: { opacity: 0.9, y: 6 },
  show: { opacity: 1, y: 0, transition: { duration: 0.28, ease: EASE_OUT } },
};

/** Modal & drawer surface reveal. */
export const scaleIn = {
  initial: { opacity: 0, scale: 0.98, y: 6 },
  animate: { opacity: 1, scale: 1, y: 0 },
  exit: { opacity: 0, scale: 0.98, y: 4 },
  transition: { duration: 0.18, ease: EASE_OUT },
} as const;

/** Dashboard route transition. */
export const pageTransition = {
  initial: { opacity: 0, y: 6 },
  animate: { opacity: 1, y: 0 },
  exit: { opacity: 0, y: -4 },
  transition: { duration: 0.2, ease: EASE_OUT },
} as const;

/** Tactile feedback for interactive controls. */
export const pressable = {
  whileHover: { y: -1 },
  whileTap: { scale: 0.985 },
  transition: springSnappy,
} as const;
