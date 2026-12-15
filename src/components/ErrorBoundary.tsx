import React from 'react';

interface State {
  hasError: boolean;
  message: string;
}

export class ErrorBoundary extends React.Component<{ children: React.ReactNode }, State> {
  constructor(props: { children: React.ReactNode }) {
    super(props);
    this.state = { hasError: false, message: '' };
  }

  static getDerivedStateFromError(error: Error): State {
    return { hasError: true, message: error.message || 'Ocurrió un error inesperado.' };
  }

  render() {
    if (this.state.hasError) {
      let friendly = this.state.message;
      try {
        const parsed = JSON.parse(this.state.message) as { error?: string; path?: string };
        if (parsed.error) {
          friendly = `Error de acceso o sincronización (${parsed.path || 'recurso'}): ${parsed.error}`;
        }
      } catch {
        // Keep raw message if not JSON
      }

      return (
        <div className="min-h-screen bg-[#f5f7fa] flex items-center justify-center p-6">
          <div className="max-w-lg w-full bg-white border border-slate-200 rounded-xl p-8">
            <p className="text-xs font-semibold tracking-widest text-[#c8102e] uppercase mb-2">
              Resguardo del Sistema
            </p>
            <h1 className="text-2xl font-bold text-[#1b365d] mb-3">
              No pudimos completar esta operación
            </h1>
            <p className="text-sm text-slate-600 mb-6 break-words">{friendly}</p>
            <button
              type="button"
              onClick={() => window.location.reload()}
              className="px-5 py-2.5 rounded-lg bg-[#1b365d] text-white text-sm font-semibold hover:bg-[#102844] transition-colors"
            >
              Recargar portal
            </button>
          </div>
        </div>
      );
    }

    return this.props.children;
  }
}
