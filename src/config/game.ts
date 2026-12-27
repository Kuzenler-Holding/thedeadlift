export const GAME_TITLE = "The Dead Lift" as const;
export const GAME_SUBTITLE = "FOOD GOES DOWN. PEOPLE GO UP." as const;

export const ROOM_CODE_LENGTH = 6 as const;
// Unambiguous uppercase alphanumeric (excludes 0/O and 1/I)
export const ROOM_CODE_ALPHABET = "23456789ABCDEFGHJKLMNPQRSTUVWXYZ" as const;

export function generateRoomCode(): string {
  let code = "";
  for (let i = 0; i < ROOM_CODE_LENGTH; i++) {
    code +=
      ROOM_CODE_ALPHABET[
        Math.floor(Math.random() * ROOM_CODE_ALPHABET.length)
      ];
  }
  return code;
}
