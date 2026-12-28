# FeedMe — Design System & Art Direction (`DESIGN.md`)

## Concept Card
- **Idea**: A daylight editorial news reader that flips behind a secret gesture into an intimate, leather-bound Espresso & Caramel private correspondence salon.
- **Metaphor**: *The Velvet Pressroom* — crisp broadsheet daylight outside, warm espresso-and-brass after-hours correspondence inside.
- **Signature**: Seamless shutter-reveal transition from FeedMe Berita into the salon, paired with tactile WhatsApp-rhythm message bubbles with specular highlights, subtle breathing ambient wallpaper, and tabular mono cryptography telemetry.
- **Emotion**: First 3 seconds inside the vault feel calm, tactile, private, and unmistakably crafted — never generic SaaS.
- **Motion verb**: *Settle like ink* (`cubic-bezier(0.22, 1, 0.36, 1)`, 180–320ms, zero overshoot).
- **Screenshot**: The split-pane Espresso Salon chat view showing floating frosted header, date-grouped bubbles with warm gold double-checks, and the floating pill composer.

## Typography
- **UI & Messages (`--font-sans`)**: `Instrument Sans` (Google Fonts) — crisp geometric-humanist grotesk, tight tracking on headers (`-0.025em`), comfortable 14–15px message reading rhythm.
- **Editorial Display (`--font-serif`)**: `Newsreader` (Google Fonts, italic & regular) — reserved sparingly for salon wordmark, empty-state display, and vault titles.
- **Crypto & Timecodes (`--font-mono`)**: `JetBrains Mono` — `font-variant-numeric: tabular-nums` for timestamps, self-destruct countdowns, OTP/PIN fields, invite codes, and E2EE key fingerprints.

## Palette System (Default: Espresso Salon + 3 Curated Themes)
- **Ground**: `#120D0A` (Deep Roasted Espresso)
- **Sidebar / Surface**: `#1A130F` (Dark Mocha)
- **Header / Floating Bar**: `rgba(34, 25, 20, 0.86)` with subtle blur & hairline border `#35271F`
- **Outgoing Bubble**: Linear gradient `#6E462C → #50311D` with `inset 0 1px 0 rgba(255,255,255,0.12)`
- **Incoming Bubble**: `#261D17` with `#3A2B22` hairline border
- **Accent**: `#D49B6A` (Burnished Caramel Brass)
- **Ink / Muted**: `#F7EFE8` / `#B69F8E` (passes WCAG AA contrast)

## Accessibility & Performance
- Respects `prefers-reduced-motion: reduce` (disables ambient drift and entrance transitions).
- Visible `:focus-visible` accent rings on all interactive controls.
- Full mobile-first 390px layout with zero horizontal overflow and ≥40px touch targets.
