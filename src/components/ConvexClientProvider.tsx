"use client";

import { ConvexProvider, ConvexReactClient } from "convex/react";
import { Component, useMemo, type ErrorInfo, type ReactNode } from "react";

const RAW_CONVEX_URL = process.env.NEXT_PUBLIC_CONVEX_URL?.trim() || "";
const CONVEX_URL = RAW_CONVEX_URL.replace(/\/+$/, "");
const FORCE_LOCAL_SIM =
  process.env.NEXT_PUBLIC_FORCE_LOCAL_SIM?.trim().toLowerCase() === "true";

function isValidAbsoluteUrl(value: string): boolean {
  if (!value) return false;
  try {
    const parsed = new URL(value);
    return parsed.protocol === "http:" || parsed.protocol === "https:";
  } catch {
    return false;
  }
}

export function isConvexConfigured(): boolean {
  if (FORCE_LOCAL_SIM) return false;
  return isValidAbsoluteUrl(CONVEX_URL);
}

interface ConvexErrorBoundaryState {
  error: Error | null;
}

class ConvexErrorBoundary extends Component<
  { children: ReactNode },
  ConvexErrorBoundaryState
> {
  state: ConvexErrorBoundaryState = { error: null };

  static getDerivedStateFromError(error: Error): ConvexErrorBoundaryState {
    return { error };
  }

  componentDidCatch(error: Error, info: ErrorInfo) {
    console.error("[ConvexErrorBoundary] Caught fatal error:", error, info);
  }

  private handleRecover = () => {
    try {
      window.sessionStorage.removeItem("deadlift_room_id");
    } catch {
      // Ignore storage access errors
    }
    this.setState({ error: null });
    window.location.reload();
  };

  render() {
    if (this.state.error) {
      return (
        <div className="flex h-dvh w-screen items-center justify-center bg-pit-void p-6 text-pit-bone">
          <div className="w-full max-w-md border border-pit-blood bg-pit-steel p-6 font-mono">
            <div className="text-[11px] uppercase tracking-[0.2em] text-pit-blood">
              {"//"} SIGNAL INTERRUPTED
            </div>
            <h1 className="mt-2 font-display text-3xl uppercase tracking-wider text-pit-bone">
              CONNECTION FAULT
            </h1>
            <p className="mt-3 text-xs leading-relaxed text-pit-stencil">
              {this.state.error.message || "Unexpected backend query fault."}
            </p>
            <p className="mt-2 text-[11px] text-pit-stencil/80">
              Cached pit room ID will be cleared so you can rejoin cleanly.
            </p>
            <button
              type="button"
              onClick={this.handleRecover}
              className="mt-5 w-full border border-pit-signal bg-pit-signal/15 px-4 py-3 text-xs font-semibold uppercase tracking-[0.18em] text-pit-signal transition-colors hover:bg-pit-signal/25"
            >
              RETURN TO TITLE
            </button>
          </div>
        </div>
      );
    }
    return this.props.children;
  }
}

export function ConvexClientProvider({ children }: { children: ReactNode }) {
  const client = useMemo(() => {
    if (FORCE_LOCAL_SIM || !isValidAbsoluteUrl(CONVEX_URL)) return null;
    return new ConvexReactClient(CONVEX_URL);
  }, []);

  if (!client) {
    return <>{children}</>;
  }

  return (
    <ConvexErrorBoundary>
      <ConvexProvider client={client}>{children}</ConvexProvider>
    </ConvexErrorBoundary>
  );
}
