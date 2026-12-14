import { create } from 'zustand'

/**
 * An invite link opened while signed out. The sign-in screens have no Join
 * sheet, so the key waits here and the sheet opens after sign-in (as the
 * web app's join page does with joinAfterAuth).
 */
interface PendingInviteState {
  code: string | null
  set: (code: string | null) => void
}

export const usePendingInvite = create<PendingInviteState>((set) => ({
  code: null,
  set: (code) => set({ code }),
}))

/** The key of an invite link (https://app.pitwall.guru/join/<key> or pitwallguru://join/<key>), if it is one. */
export function inviteKeyOf(url: string | null): string | null {
  const m = url?.match(/\/join\/([^/?#]+)/) ?? url?.match(/^pitwallguru:\/\/join\/([^/?#]+)/)
  return m ? decodeURIComponent(m[1]) : null
}
