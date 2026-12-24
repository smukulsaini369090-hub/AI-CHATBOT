"use client";

import { Component, type ErrorInfo, type ReactNode } from "react";
import { AlertTriangle, RotateCcw } from "lucide-react";

interface ErrorBoundaryProps {
  scope?: string;
  children: ReactNode;
}

interface ErrorBoundaryState {
  hasError: boolean;
  message: string;
}

export class ErrorBoundary extends Component<ErrorBoundaryProps, ErrorBoundaryState> {
  constructor(props: ErrorBoundaryProps) {
    super(props);
    this.state = { hasError: false, message: "" };
  }

  static getDerivedStateFromError(error: Error): ErrorBoundaryState {
    return {
      hasError: true,
      message: error.message || "Unexpected rendering error.",
    };
  }

  override componentDidCatch(error: Error, info: ErrorInfo): void {
    console.error(`[Nexus ErrorBoundary:${this.props.scope ?? "app"}]`, error, info);
  }

  private handleReset = () => {
    this.setState({ hasError: false, message: "" });
  };

  override render() {
    if (!this.state.hasError) {
      return this.props.children;
    }

    return (
      <div
        role="alert"
        className="flex flex-col items-center justify-center gap-3 rounded-xl border border-[var(--status-crimson)]/30 bg-[var(--status-crimson-soft)] p-6 text-center"
      >
        <AlertTriangle className="h-6 w-6 text-[var(--status-crimson)]" strokeWidth={1.75} aria-hidden="true" />
        <div className="space-y-1">
          <h3 className="text-sm font-semibold text-[var(--text-primary)]">
            {this.props.scope ? `${this.props.scope} encountered an error` : "Something went wrong"}
          </h3>
          <p className="max-w-md text-xs text-[var(--text-secondary)]">{this.state.message}</p>
        </div>
        <button
          type="button"
          onClick={this.handleReset}
          className="inline-flex items-center gap-1.5 rounded-lg border border-[var(--border-strong)] bg-[var(--bg-surface-2)] px-3 py-1.5 text-xs font-medium text-[var(--text-primary)] transition hover:bg-[var(--bg-surface-3)]"
        >
          <RotateCcw className="h-3.5 w-3.5" strokeWidth={1.75} aria-hidden="true" />
          Retry view
        </button>
      </div>
    );
  }
}
