"use client";

import { useQuery } from "convex/react";
import { makeFunctionReference } from "convex/server";
import { Component, useEffect, type ReactNode, type RefObject } from "react";
import { applyConvexPositions, type FloorPositionRow } from "@/lib/livePositions";
import type { LiveRemotePosition } from "@/types/game";

const getFloorPositionsRef = makeFunctionReference<
  "query",
  { roomId: string; floor: number },
  FloorPositionRow[]
>("game:getFloorPositions");

interface ErrorBoundaryProps {
  resetKey: string;
  children: ReactNode;
}

interface ErrorBoundaryState {
  hasError: boolean;
}

/**
 * Silent boundary so if Convex Cloud hasn't deployed `getFloorPositions` yet,
 * position sync fails quietly instead of triggering the full-screen CONNECTION FAULT screen.
 */
class PositionSyncErrorBoundary extends Component<
  ErrorBoundaryProps,
  ErrorBoundaryState
> {
  state: ErrorBoundaryState = { hasError: false };

  static getDerivedStateFromError(): ErrorBoundaryState {
    return { hasError: true };
  }

  componentDidUpdate(prevProps: ErrorBoundaryProps) {
    if (prevProps.resetKey !== this.props.resetKey && this.state.hasError) {
      this.setState({ hasError: false });
    }
  }

  componentDidCatch() {
    // Intentionally silent — room state remains fully playable
  }

  render() {
    if (this.state.hasError) return null;
    return this.props.children;
  }
}

export interface ConvexPositionSyncProps {
  roomId: string;
  floor: number;
  selfId: string;
  enabled: boolean;
  livePositionsRef: RefObject<Map<string, LiveRemotePosition>>;
}

function ConvexPositionSyncInner({
  roomId,
  floor,
  selfId,
  enabled,
  livePositionsRef,
}: ConvexPositionSyncProps) {
  const rows = useQuery(
    getFloorPositionsRef,
    enabled && roomId ? { roomId, floor } : "skip"
  );

  useEffect(() => {
    if (!enabled || !rows) return;
    const receivedAt = performance.now();
    const apply = () => {
      const map = livePositionsRef.current;
      if (map) {
        applyConvexPositions(map, rows, selfId, floor, receivedAt, performance.now());
      }
    };
    apply();
    // A row skipped in favour of a fresh relay entry is picked up once that entry expires
    const id = window.setInterval(apply, 1000);
    return () => window.clearInterval(id);
  }, [enabled, rows, selfId, floor, livePositionsRef]);

  return null;
}

export function ConvexPositionSync(props: ConvexPositionSyncProps) {
  if (!props.enabled) return null;
  return (
    <PositionSyncErrorBoundary resetKey={`${props.roomId}:${props.floor}`}>
      <ConvexPositionSyncInner {...props} />
    </PositionSyncErrorBoundary>
  );
}
