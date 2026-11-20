/** "Hide logo on GIFs and screenshots" setting: true in browser.storage.local means no logo is drawn on recorded GIFs or AI agent screenshots */
export const HIDE_GIF_LOGO_KEY = "gifRecordingHideLogo";
/**
 * "Record GIFs in background tabs" setting: true in browser.storage.local lets GIF frames and AI agent screenshots of
 * a background tab be taken through chrome.debugger. Off by default: the browser shows a "started debugging" bar
 * while it is in use.
 */
export const BACKGROUND_GIF_KEY = "gifRecordingInBackground";
