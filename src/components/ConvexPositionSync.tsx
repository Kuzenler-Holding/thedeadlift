"use client";

import { useQuery } from "convex/react";
import { makeFunctionReference } from "convex/server";
import { Component, useEffect, type ReactNode, type RefObject } from "react";
import type { LiveRemotePosition, PlayerFacing } from "@/types/game";

interface FloorPositionRow {
  playerId: string;
  floor: number;
  x: number;
  y: number;
  vx: number;
  vy: number;
  facing: PlayerFacing;
  updatedAt: number;
}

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
    const map = livePositionsRef.current;
    if (!map) return;
    const nowPerf = performance.now();
    for (const row of rows) {
      if (row.playerId === selfId) continue;
      const prev = map.get(row.playerId);
      const nextSeq = row.updatedAt;
      if (prev && nextSeq < prev.seq) continue;
      map.set(row.playerId, {
        x: row.x,
        y: row.y,
        vx: row.vx,
        vy: row.vy,
        facing: row.facing,
        floor: row.floor,
        seq: nextSeq,
        receivedAt: nowPerf,
      });
    }
  }, [enabled, rows, selfId, livePositionsRef]);

  return null;
}

export function ConvexPositionSync(props: ConvexPositionSyncProps) {
  if (!props.enabled) return null;
  return (
    <PositionSyncErrorBoundary resetKey={props.roomId}>
      <ConvexPositionSyncInner {...props} />
    </PositionSyncErrorBoundary>
  );
}
