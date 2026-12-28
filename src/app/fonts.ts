import { preload } from "react-dom";
import "./fonts.css";

/** Sora (display), Manrope (reading and interface), JetBrains Mono (labels and data), Noto Kufi Arabic and IBM Plex Sans Arabic. */
export const MAIN_FONTS = [
  "/fonts/sora-v17/latin.woff2",
  "/fonts/manrope-v23/latin.woff2",
  "/fonts/jetbrains-mono-v24/latin.woff2",
  "/fonts/noto-kufi-arabic-v27/arabic.woff2",
  "/fonts/ibm-plex-sans-arabic-v15/arabic-400.woff2",
  "/fonts/ibm-plex-sans-arabic-v15/arabic-500.woff2",
  "/fonts/ibm-plex-sans-arabic-v15/arabic-600.woff2",
];

/** Asks the browser for the main script of each font before it has read the styles. The rest is fetched when a page needs it. */
export function preloadFonts() {
  for (const file of MAIN_FONTS) preload(file, { as: "font", type: "font/woff2", crossOrigin: "anonymous" });
}
