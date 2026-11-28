/// <reference types="vite/client" />

interface ImportMetaEnv {
  /**
   * Where the classic edition of the app is published, relative to this one
   * (e.g. `../`). Set by the GitHub Pages workflow; unset in local dev.
   */
  readonly VITE_SWITCH_URL?: string;
  /** `'true'` while this edition is on trial at /beta/, which shows a Beta badge. */
  readonly VITE_BETA?: string;
}
