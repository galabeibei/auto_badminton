/// <reference types="vite/client" />

interface ImportMetaEnv {
  /**
   * Where the other edition of the app is published, relative to this one:
   * `./beta/` from the site root, `../` from the trial at /beta/. Set by the
   * GitHub Pages workflow; unset in local dev.
   */
  readonly VITE_SWITCH_URL?: string;
  /** What the header link to the other edition says (試用新版 / 回到正式版). */
  readonly VITE_SWITCH_LABEL?: string;
  /** `'true'` on the edition on trial at /beta/, which shows a Beta badge. */
  readonly VITE_BETA?: string;
}
