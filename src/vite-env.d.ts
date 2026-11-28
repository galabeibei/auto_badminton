/// <reference types="vite/client" />

interface ImportMetaEnv {
  /**
   * Where the other edition of the app is published, relative to this one
   * (e.g. `./beta/`). Set by the GitHub Pages workflow; unset in local dev.
   */
  readonly VITE_SWITCH_URL?: string;
}
