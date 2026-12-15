let monacoLoadPromise: Promise<typeof import('monaco-editor')> | null = null;
let activeEditorInstances = 0;

export function getActiveEditorCount(): number {
  return activeEditorInstances;
}

export function trackEditorMount(): () => void {
  activeEditorInstances++;
  let disposed = false;
  return () => {
    if (!disposed) {
      disposed = true;
      activeEditorInstances = Math.max(0, activeEditorInstances - 1);
    }
  };
}

export function ensureMonacoWorkersConfigured(): void {
  const g = globalThis as any;
  if (g.MonacoEnvironment?.__synoraConfigured) return;
  g.MonacoEnvironment = {
    __synoraConfigured: true,
    getWorker(_moduleId: string, label: string) {
      if (label === 'json') {
        return new Worker(new URL('monaco-editor/language/json/json.worker', import.meta.url), { type: 'module' });
      }
      if (label === 'css' || label === 'scss' || label === 'less') {
        return new Worker(new URL('monaco-editor/language/css/css.worker', import.meta.url), { type: 'module' });
      }
      if (label === 'html' || label === 'handlebars' || label === 'razor') {
        return new Worker(new URL('monaco-editor/language/html/html.worker', import.meta.url), { type: 'module' });
      }
      if (label === 'typescript' || label === 'javascript') {
        return new Worker(new URL('monaco-editor/language/typescript/ts.worker', import.meta.url), { type: 'module' });
      }
      return new Worker(new URL('monaco-editor/editor/editor.worker', import.meta.url), { type: 'module' });
    },
  };
}

/**
 * Lazily loads monaco-editor and configures @monaco-editor/react loader once.
 */
export async function loadMonacoLazy(): Promise<typeof import('monaco-editor')> {
  if (!monacoLoadPromise) {
    monacoLoadPromise = (async () => {
      ensureMonacoWorkersConfigured();
      const [monacoMod, reactMonacoMod] = await Promise.all([
        import('monaco-editor'),
        import('@monaco-editor/react'),
      ]);
      reactMonacoMod.loader.config({ monaco: monacoMod });
      return monacoMod;
    })();
  }
  return monacoLoadPromise;
}
