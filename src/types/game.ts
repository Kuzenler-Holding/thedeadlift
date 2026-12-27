import type {
  AlignmentId,
  CommsMode,
  DishCategory,
  DishKind,
  ItemId,
  LobbyPreset,
  PactKind,
  PactStatus,
  PlateId,
  QuickPingText,
  RankGrade,
  RepTier,
  ScarKind,
  SubRoleId,
  TableItemKind,
  ThermalMode,
} from "@/config/game";

export type PlayerFacing = "UP" | "DOWN" | "LEFT" | "RIGHT";

export type MovementTransport = "CLOUDFLARE_WS" | "CONVEX" | "LOCAL";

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

export type PlayerPose =
  | "IDLE"
  | "WALK"
  | "EAT"
  | "STRIKE"
  | "RESTRAINED"
  | "DEAD";

export interface ClientSlabDishView {
  id: string;
  kind: TableItemKind;
  label: string;
  normX: number;
  normY: number;
  hungerGain: number;
  hpGain: number;
  panicDelta: number;
  eaten: boolean;
  eatenBy?: string;
  eatenFloor?: number;
  // Additive Wave 3 2D unification fields (never expose raw poisoned or ownerId)
  ownerLabel?: string;
  isOwnDish?: boolean;
  poisonedBySelf?: boolean;
  // Additive V3 circular feast / drink fields
  itemCategory?: DishCategory;
  energyGain?: number;
  trustDelta?: number;
  effectivePotencyPct?: number;
}

export interface ClientPactView {
  id: string;
  day: number;
  kind: PactKind;
  status: PactStatus;
  fromId: string;
  fromName: string;
  fromFloor: number;
  toId: string;
  toName: string;
  toFloor: number;
}

export type GamePhase =
  | "LOBBY"
  | "CHAPTER_CARD"
  | "PRE_DROP"
  | "DROP"
  | "LOCKDOWN"
  | "PURGE"
  | "ENDED";

export type RoleId = "INMATE" | "SMUGGLER" | "GLUTTON" | "KEEPER";

export type IntercomChannel = "ABOVE" | "CELL" | "BELOW" | "DEAD";

export type WinnerType =
  | "SURVIVORS"
  | "LAST_ALIVE"
  | "SMUGGLER"
  | "ALL_DEAD"
  | "GLUTTON_DOMINANT"
  | "ORDER_WIN"
  | "RAVAGERS_WIN";

export type ThermalChoice = "DUMP" | "FORCE_EAT" | "SEAL";

export type ManifestItemStatus = "ON_SLAB" | "TAKEN" | "GHOST";

export type ItemUseMode =
  | "STRIKE"
  | "INTIMIDATE"
  | "CONSUME"
  | "LACE_SLAB"
  | "RESTRAIN"
  /** @deprecated Wave 0-2 UI compatibility shim; replaced by free passRationDown. Remove in Wave 3. */
  | "WINCH_DROP"
  | "WINCH_RAID"
  | "WINCH_SNAG"
  | "WINCH_LOCK";

export interface ClientManifestItem {
  slot: number;
  plateId: PlateId;
  ownerLabel: string;
  status: ManifestItemStatus;
  takenOnFloor?: number;
}

export interface ClientDossierRow {
  playerId: string;
  nickname: string;
  role: RoleId;
  alive: boolean;
  isWinner: boolean;
  rank: RankGrade;
  score: number;
  daysSurvived: number;
  finalHp: number;
  finalHunger: number;
  finalPanic: number;
  damageDealt: number;
  rationsShared: number;
  hoardsTriggered: number;
  traysBreached: number;
  scrapsTaken: number;
  cctvScans: number;
  deathReason?: string;
  statusLabel: string;
}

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
  itemChargesLeft: number; // 0..2; crowbar resets each day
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
  // Additive V2.0 optional fields
  chosenPlate?: PlateId;
  preferredDish?: DishKind;
  scar?: ScarKind | null;
  bloodStained?: boolean;
  lockdownReady?: boolean;
  pendingThermal?: boolean; // isSelf only
  gluttonQuota?: number; // isSelf or phase === "ENDED"
  codeBroken?: boolean; // isSelf or phase === "ENDED"
  poisonedPending?: boolean; // isSelf only
  poisonedLingering?: boolean; // isSelf only
  shovedUntil?: number;
  shoveUsedThisDrop?: boolean;
  brawlUsedThisLockdown?: boolean;
  rank?: RankGrade;
  score?: number;
  // Additive V3 optional fields (strictly hide alignment/subRole/trust unless isSelf or ENDED)
  energy?: number;
  trust?: number | null;
  repTier?: RepTier;
  alignment?: AlignmentId | null;
  subRole?: SubRoleId | null;
  hostileActs?: number;
  restedToday?: boolean;
  hasGrudgeOnCellmate?: boolean;
  canAttackCellmate?: boolean;
  attackGateReason?: string;
  frameUsed?: boolean;
  warrantUsedToday?: boolean;
  // Rules V4 (DEC-023). Self only, except ledgerPoints which everyone sees once ENDED
  accuseChargesLeft?: number;
  accusedToday?: boolean;
  /** Crime (RAVAGERS) or deed (ORDER) done today and not cancelled so far. */
  scoringToday?: boolean;
  ledgerPoints?: number;
  // Downtime V5 (DEC-024), self only
  freeActionsLeft?: number;
  freeActionsUsed?: FreeAction[];
  activity?: { kind: RoomActivity; endsAt: number } | null;
  /** Public: this inmate's plate was not sent today. */
  shortedToday?: boolean;
}

export interface ClientFloorView {
  floor: number;
  inmates: ClientPlayerView[];
  isSoloCell: boolean;
  hasWeightAlarm: boolean;
  isCctvWatched: boolean;
  // Additive V2.0 optional fields
  hasBloodDecal?: boolean;
  isHoistLocked?: boolean;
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
  // Additive V2.0 optional fields
  manifest?: ClientManifestItem[];
  scrapedThisDrop?: boolean;
  poisonedBySelf?: boolean;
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
  // Additive V2.0 optional field (KEEPER only)
  codeStatus?: "CLEAN" | "FLAGGED";
  // Additive V3 optional field (WITNESS only)
  stolenPlatesCount?: number;
}

export type RoomActivity = "REST" | "WASH" | "SEARCH" | "LISTEN";
export type FreeAction = RoomActivity | "PATCH_UP" | "SHARE_FOOD" | "BONES" | "VOUCH";
export type LookDirection = "ABOVE" | "BELOW";
export type BonesPick = "SKULL" | "RIB" | "FIST";

export interface ClientLookView {
  direction: LookDirection;
  floor: number;
  slabHere: boolean;
  inmates: Pick<
    ClientPlayerView,
    | "id"
    | "nickname"
    | "alive"
    | "slotIndex"
    | "posX"
    | "posY"
    | "facing"
    | "pose"
    | "poseUntil"
    | "lastAction"
    | "repTier"
    | "bloodStained"
  >[];
}

export interface ClientBonesView {
  status: "OFFERED" | "PICKING" | "DONE";
  opponentId: string;
  opponentName: string;
  offeredBySelf: boolean;
  endsAt: number;
  ownPick: BonesPick | null;
  /** Only once DONE. */
  opponentPick: BonesPick | null;
  result: "WON" | "LOST" | "DRAW" | null;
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
  // Additive V2.0 optional fields
  lobbyPreset?: LobbyPreset;
  commsMode?: CommsMode;
  readyCount?: number;
  readyTotal?: number;
  thermalMode?: ThermalMode;
  winnerTags?: string[];
  dossier?: ClientDossierRow[];
  // Additive V3 optional fields
  totalHostileActs?: number;
  /** Pit Ledger (DEC-023): team points, refreshed only at blackout. */
  ledger?: { order: number; ravagers: number };
  // Downtime V5 (DEC-024), all private to the viewer
  look?: ClientLookView | null;
  /** Someone on these neighbouring floors is watching the viewer's cell. */
  watchedFrom?: LookDirection[];
  bones?: ClientBonesView | null;
  activePacts?: ClientPactView[];
  smugglerEnabled?: boolean;
  thermalEndsAt?: number | null;
}

export interface GameActions {
  setLoadout: (item: ItemId) => Promise<void>;
  setFillWithBots: (fill: boolean) => Promise<void>;
  setMaxDays: (maxDays: number) => Promise<void>;
  startMatch: () => Promise<void>;
  moveSelf: (
    x: number,
    y: number,
    facing: PlayerFacing,
    vx?: number,
    vy?: number,
    /** Send even if nothing changed (respawn, new phase) */
    force?: boolean
  ) => void;
  takeRation: (dishId?: string) => Promise<void>;
  hoardRation: (dishId?: string) => Promise<void>;
  eatPocketRation: () => Promise<void>;
  crackContrabandTray: () => Promise<void>;
  useItem: (mode: ItemUseMode, dishId?: string) => Promise<void>;
  peekCctv: () => Promise<void>;
  sendIntercom: (channel: IntercomChannel, text: string) => Promise<void>;
  resetMatch: () => Promise<void>;
  leaveRoom: () => void;
  // Additive V2.0 optional actions (required in Wave 3)
  setLobbyPreset?: (preset: LobbyPreset) => Promise<void>;
  setCommsMode?: (mode: CommsMode) => Promise<void>;
  setChosenPlate?: (plate: PlateId) => Promise<void>;
  setPreferredDish?: (kind: DishKind) => Promise<void>;
  scrapeTray?: () => Promise<void>;
  passRationDown?: () => Promise<void>;
  resolveThermal?: (choice: ThermalChoice) => Promise<void>;
  shoveCellmate?: () => Promise<void>;
  brawlCellmate?: () => Promise<void>;
  toggleReady?: () => Promise<void>;
  sendQuickPing?: (ping: QuickPingText) => Promise<void>;
  spectateFloor?: (floor: number) => Promise<void>;
  // Additive V3 optional actions
  restAtBunk?: () => Promise<void>;
  proposePact?: (targetPlayerId: string, kind: PactKind) => Promise<void>;
  respondPact?: (pactId: string, accept: boolean) => Promise<void>;
  frameDishes?: (dishIdA: string, dishIdB: string) => Promise<void>;
  issueWarrant?: () => Promise<void>;
  accuse?: (targetPlayerId: string) => Promise<void>;
  // Downtime V5 (DEC-024)
  startActivity?: (kind: RoomActivity) => Promise<void>;
  cancelActivity?: () => Promise<void>;
  lookAt?: (direction: LookDirection | null) => Promise<void>;
  patchUp?: () => Promise<void>;
  shareFood?: () => Promise<void>;
  offerBones?: () => Promise<void>;
  respondBones?: (accept: boolean) => Promise<void>;
  pickBones?: (pick: BonesPick) => Promise<void>;
  vouch?: (targetPlayerId: string) => Promise<void>;
  setSmugglerEnabled?: (enabled: boolean) => Promise<void>;
}
