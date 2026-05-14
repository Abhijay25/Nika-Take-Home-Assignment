/// <reference types="vite/client" />

interface ImportMetaEnv {
  readonly VITE_OLLAMA_BASE_URL: string | undefined;
  readonly VITE_OLLAMA_MODEL: string | undefined;
}

interface ImportMeta {
  readonly env: ImportMetaEnv;
}
