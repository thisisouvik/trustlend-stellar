---
version: 2
name: TrustLend
description: Visual and interaction guidelines for the Stellar lending app.
---

# TrustLend interface

Use [the theme tokens](app/theme.css) for colors, radii and shadows. The light theme opens on white with indigo actions. Dark mode uses navy surfaces and lighter indigo. Keep the saved theme across the landing page, wallet flow, guide and dashboard.

- Use Plus Jakarta Sans for headings, Inter for reading and JetBrains Mono for technical values. The app bundles these fonts locally.
- Use the layered mark for navigation. The homepage illustration shows a sample trust score and repayment. Keep examples separate from account data and platform metrics.
- Give borrowers and lenders separate entry points. A selection sets the initial role for a new wallet. Existing wallets retain their stored role.
- Keep the walkthrough operable with the keyboard. The active progress bar controls the six-second advance. Pause it off screen, after manual selection and when visitors request reduced motion.
- Check mobile, tablet and desktop layouts in both themes. Run the landing checks with `npx playwright test e2e/landing.spec.ts`.

## Archived design proposal

The following Obsidian Vault specification records an earlier direction. Use the guidelines above and the implemented theme for current work.

# 1. Overview

TrustLend operates across two tightly coupled visitor modes:
- **Persuade (`/` and `/auth`):** Convey uncompromising cryptographic finality, institutional credit discipline, and verifiable on-chain trust—without soft SaaS clichés or speculative hype.
- **Operate (`/dashboard/*` and `/docs/*`):** Prioritize dense scanability, tabular numerical precision, explicit risk state encoding, and zero-ambiguity transaction confirmation.

The visual identity merges **Swiss Architectural Brutalism** (hairline 1px grid seams, sharp corners, structural rule hierarchy, generous negative space) with **Obsidian Financial Telemetry** (carbon obsidian surfaces anchored by burnished Amber Gold for user conviction and Settlement Emerald for verified liquidity).

---

# 2. Colors

The palette avoids generic SaaS purple-cyan gradients, blur orbs, and uncalibrated translucent overlays. Light ("Daylight Ledger") and Dark ("Obsidian Vault") themes are independently composed for >= 4.5:1 WCAG AA body contrast and >= 3.0:1 UI control contrast.

```yaml
colors:
  dark:
    bg: "#090B10"
    bgSubtle: "#0E1118"
    surface: "#121620"
    surface2: "#181D2B"
    surfaceHover: "#1F2536"
    border: "#262D40"
    borderStrong: "#3A445E"
    fg: "#F4F6FA"
    fgMuted: "#A3AEC2"
    fgSubtle: "#7C88A0"
    primary: "#F59E0B"
    primaryHover: "#FBBF24"
    primaryFg: "#090B10"
    primarySoft: "#2A1E08"
    primarySoftFg: "#FCD34D"
    accent: "#10B981"
    accentHover: "#34D399"
    accentFg: "#052E16"
    accentSoft: "#0B2920"
    accentSoftFg: "#6EE7B7"
    danger: "#EF4444"
    warning: "#F59E0B"
    info: "#38BDF8"
  light:
    bg: "#F4F5F7"
    bgSubtle: "#EAECEF"
    surface: "#FFFFFF"
    surface2: "#EFF1F5"
    surfaceHover: "#F7F8FA"
    border: "#D5DAE3"
    borderStrong: "#94A3B8"
    fg: "#0B0F19"
    fgMuted: "#475569"
    fgSubtle: "#64748B"
    primary: "#B45309"
    primaryHover: "#92400E"
    primaryFg: "#FFFFFF"
    primarySoft: "#FEF3C7"
    primarySoftFg: "#78350F"
    accent: "#0F766E"
    accentHover: "#115E59"
    accentFg: "#FFFFFF"
    accentSoft: "#CCFBF1"
    accentSoftFg: "#115E59"
    danger: "#DC2626"
    warning: "#B45309"
    info: "#0369A1"
```

---

# 3. Typography

A precision financial tri-stack derived from institutional finance (`IBM Plex Sans`), architectural grotesk (`Space Grotesk`), and tabular cryptographic telemetry (`JetBrains Mono`).

- **`Space Grotesk`** commands display headings (`500`, `600`, `700`), balanced wrapping (`text-wrap: balance`), tight tracking (`-0.03em`), and crisp figure presence.
- **`IBM Plex Sans`** carries all prose, tables, navigation, and form controls (`400`, `500`, `600`, `700`) with comfortable `45ch–75ch` reading measure and `text-wrap: pretty`.
- **`JetBrains Mono`** is reserved strictly for financial metrics, hashes, addresses, Soroban/RPC readings, and ledger timestamps using `font-variant-numeric: tabular-nums slashed-zero`. Never use monospace on prose headings or standard UI labels.

```yaml
typography:
  display:
    fontFamily: "Space Grotesk, ui-sans-serif, system-ui, sans-serif"
    fontSize: "clamp(2.5rem, 5vw, 4.25rem)"
    fontWeight: 700
    lineHeight: 1.02
    letterSpacing: "-0.035em"
  h2:
    fontFamily: "Space Grotesk, ui-sans-serif, system-ui, sans-serif"
    fontSize: "clamp(1.75rem, 3vw, 2.5rem)"
    fontWeight: 700
    lineHeight: 1.08
    letterSpacing: "-0.025em"
  body:
    fontFamily: "IBM Plex Sans, ui-sans-serif, system-ui, sans-serif"
    fontSize: "16px"
    fontWeight: 400
    lineHeight: 1.55
    letterSpacing: "0em"
  mono:
    fontFamily: "JetBrains Mono, ui-monospace, monospace"
    fontSize: "13px"
    fontWeight: 500
    lineHeight: 1.4
    letterSpacing: "0em"
```

---

# 4. Layout

- Container max width: `1200px` (`width: min(1200px, calc(100% - 2rem))`).
- Grid discipline: Asymmetric editorial splits (`1.15fr / 0.85fr`), hairline-bordered bento grids (`gap: 1px` on `border`), sticky navigation ledgers, and responsive <768px card fallbacks for financial tables.
- Section separation relies on 1px structural dividers (`border-t border-border`) and surface contrast steps (`bg` vs `bg-subtle`) rather than floating shadows.

```yaml
spacing:
  xs: "4px"
  sm: "8px"
  md: "16px"
  lg: "24px"
  xl: "48px"
  sectionY: "88px"
```

---

# 5. Elevation & Depth

Depth is expressed primarily via surface value steps (`--bg -> --surface -> --surface-2`), crisp 1px borders (`--border`, `--border-strong`), and restrained low-offset structural shadows. Zero ambient colored glow halos.

---

# 6. Shapes

Architectural, disciplined radii replace soft generic pill containers:

```yaml
rounded:
  sm: "4px"
  md: "6px"
  lg: "10px"
  xl: "12px"
```

---

# 7. Motion & Micro-interaction

Every transition respects `prefers-reduced-motion`, uses exponential ease-out (`cubic-bezier(0.16, 1, 0.3, 1)`), and avoids scatter fade-ups on repetitive card grids. Motion answers user actions (`hover`, `active`, stepper switch, live score updates).

```yaml
motion:
  easeOut:
    duration: "180ms"
    delay: "0ms"
    timingFunction: "cubic-bezier(0.16, 1, 0.3, 1)"
  heroReveal:
    duration: "550ms"
    delay: "0ms"
    timingFunction: "cubic-bezier(0.16, 1, 0.3, 1)"
  drawerToggle:
    duration: "200ms"
    delay: "0ms"
    timingFunction: "cubic-bezier(0.16, 1, 0.3, 1)"
```

---

# 8. Voice & Content Strategy

- Direct, verifiable, plain-English financial copy anchored in concrete numbers and contract reality.
- Headings speak cleanly without decorative ALL-CAPS eyebrow pills stacked above them.
- Active verbs on controls ("Sign in with wallet", "Fund request", "Confirm repayment") paired with clear recovery guidance on errors.

---

# 9. Components

- **Buttons (`components/ui/button.tsx`):** Crisp `rounded-md` geometry (`4px`–`6px`), bold weight (`600`), clear focus rings, high-contrast Signal Amber primary fills in dark mode and Burnished Amber (`#B45309`) fills in light mode.
- **Ledger Cards & Tables:** Hairline-divided surfaces with `tabular-nums slashed-zero` on all numeric cells, amounts, APRs, and trust scores.
- **Browser Surfaces (`app/globals.css`):** Custom `--primary`-tinted `::selection`, `caret-color`, styled thin scrollbars, and `2px` `--ring` focus outlines.

---

# 10. Do's and Don'ts

- **Do:** Keep financial amounts, hashes, and percentages right-aligned or aligned in `tabular-nums`.
- **Do:** Use bespoke obsidian/amber SVG emblems, real Soroban contract visuals, and Lucide SVGs (`1.75px` stroke).
- **Don't:** Add purple-to-cyan gradients, blur glow orbs, gradient headline text, or all-caps decorative eyebrows above headings.
- **Don't:** Use emoji characters as UI icons or scatter slow fade-up animations across every grid item.
