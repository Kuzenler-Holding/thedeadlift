import type { DishKind, ItemId } from "@/config/game";

export type PlayerFacing = "UP" | "DOWN" | "LEFT" | "RIGHT";

export type PlayerPose =
  | "IDLE"
  | "WALK"
  | "EAT"
  | "STRIKE"
  | "RESTRAINED"
  | "DEAD";

export interface ClientSlabDishView {
  id: string;
  kind: DishKind;
  label: string;
  normX: number;
  normY: number;
  hungerGain: number;
  hpGain: number;
  panicDelta: number;
  eaten: boolean;
  eatenBy?: string;
  eatenFloor?: number;
}

export type GamePhase =
  | "LOBBY"
  | "CHAPTER_CARD"
  | "DROP"
  | "LOCKDOWN"
  | "PURGE"
  | "ENDED";

export type RoleId = "INMATE" | "SMUGGLER";

export type IntercomChannel = "ABOVE" | "CELL" | "BELOW" | "DEAD";

export type WinnerType = "SURVIVORS" | "LAST_ALIVE" | "SMUGGLER";

export type ItemUseMode =
  | "STRIKE"
  | "INTIMIDATE"
  | "CONSUME"
  | "LACE_SLAB"
  | "RESTRAIN"
  | "WINCH_DROP"
  | "WINCH_RAID";

export interface ClientPlayerView {
  id: string;
  nickname: string;
  isBot: boolean;
  isHost: boolean;
  isSelf: boolean;
  alive: boolean;
  floor: number; // 0 in lobby, 1..N during match
  slotIndex: number; // 0 or 1 inside concrete cell
  hp: number;
  hunger: number;
  panic: number;
  item: ItemId;
  itemChargesLeft: number; // 0 or 1; crowbar resets each day
  pocketRations: number;
  cctvChargesLeft: number;
  cctvUsedThisDrop: boolean;
  restrainedUntil: number;
  intimidatedUntil: number;
  role: RoleId | null; // null unless isSelf or phase === "ENDED"
  deathReason?: string;
  posX: number;
  posY: number;
  facing: PlayerFacing;
  pose: PlayerPose;
  poseUntil: number;
  lastAction: string;
}

export interface ClientFloorView {
  floor: number;
  inmates: ClientPlayerView[];
  isSoloCell: boolean;
  hasWeightAlarm: boolean;
  isCctvWatched: boolean;
}

export interface ClientSlabView {
  currentFloor: number; // 1..totalFloors during DROP, totalFloors during LOCKDOWN
  rationsTotal: number;
  rationsRemaining: number;
  contrabandIntact: boolean;
  contrabandBreachedFloor: number | null;
  contrabandBreachedBy: string | null;
  weightAlarmFloor: number | null;
  weightAlarmAt: number | null;
  tableDishes: ClientSlabDishView[];
}

export interface ClientEventView {
  id: string;
  day: number;
  type: "SYSTEM" | "ALARM" | "BREACH" | "VIOLENCE" | "DEATH" | "HALLUCINATION";
  text: string;
  floor?: number;
  createdAt: number;
  isHallucination?: boolean;
}

export interface ClientMessageView {
  id: string;
  channel: IntercomChannel;
  senderName: string;
  senderFloor: number;
  text: string;
  createdAt: number;
  isHallucination?: boolean;
}

export interface ClientCctvView {
  targetFloor: number;
  expiresAt: number;
  inmates: {
    id: string;
    nickname: string;
    hp: number;
    alive: boolean;
    lastAction: string;
  }[];
  rationsRemaining: number;
  contrabandIntact: boolean;
}

export interface ClientRoomState {
  mode: "CONVEX" | "LOCAL_SIM";
  roomId: string;
  code: string;
  phase: GamePhase;
  day: number;
  maxDays: number;
  phaseEndsAt: number;
  serverNow: number;
  fillWithBots: boolean;
  totalFloors: number;
  aliveCount: number;
  totalCount: number;
  smugglerDeliveries: number;
  winnerType: WinnerType | null;
  winnerSummary: string | null;
  self: ClientPlayerView;
  cellmate: ClientPlayerView | null;
  floors: ClientFloorView[];
  players: ClientPlayerView[];
  slab: ClientSlabView;
  events: ClientEventView[];
  messages: Record<IntercomChannel, ClientMessageView[]>;
  activeCctv: ClientCctvView | null;
}

export interface GameActions {
  setLoadout: (item: ItemId) => Promise<void>;
  setFillWithBots: (fill: boolean) => Promise<void>;
  setMaxDays: (maxDays: number) => Promise<void>;
  startMatch: () => Promise<void>;
  moveSelf: (x: number, y: number, facing: PlayerFacing) => void;
  takeRation: (dishId?: string) => Promise<void>;
  hoardRation: (dishId?: string) => Promise<void>;
  eatPocketRation: () => Promise<void>;
  crackContrabandTray: () => Promise<void>;
  useItem: (mode: ItemUseMode, dishId?: string) => Promise<void>;
  peekCctv: () => Promise<void>;
  sendIntercom: (channel: IntercomChannel, text: string) => Promise<void>;
  resetMatch: () => Promise<void>;
  leaveRoom: () => void;
}
