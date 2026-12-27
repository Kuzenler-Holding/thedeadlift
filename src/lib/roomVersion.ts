/**
 * What browser and server have to agree on to share a room. A tab that was open while a new version
 * went online cannot draw the new rooms, so it is asked to reload instead of being let in.
 * Raise it whenever PitView or Action change in a way older pages cannot handle.
 */
export const ROOM_VERSION = 5;
export const TOO_OLD = "THE PIT HAS CHANGED. RELOAD THE PAGE";
