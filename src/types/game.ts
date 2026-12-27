export type PlayerFacing = "UP" | "DOWN" | "LEFT" | "RIGHT";

export interface LiveRemotePosition {
  x: number;
  y: number;
  vx: number;
  vy: number;
  facing: PlayerFacing;
  floor: number;
  seq: number;
  receivedAt: number;
  source: "RELAY" | "CONVEX";
}
