/// <reference types="vite/client" />

interface ImportMetaEnv {
  readonly VITE_CHECKOUT_MODE?: string;
}

interface ImportMeta {
  readonly env: ImportMetaEnv;
}
