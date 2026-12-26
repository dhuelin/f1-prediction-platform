import * as WebBrowser from 'expo-web-browser'

/** The public pages of pitwall.guru, the same for every build and server. */
export const PRIVACY_URL = 'https://pitwall.guru/privacy'
export const SUPPORT_URL = 'https://pitwall.guru/support'

/** Opens one of them over the app, so the player comes straight back. */
export function openPage(url: string): void {
  WebBrowser.openBrowserAsync(url).catch(e => console.warn('Could not open', url, e))
}
