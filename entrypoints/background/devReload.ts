/**
 * An extension loaded from a folder ("Load unpacked", e.g. dist/chrome-mv3) reloads itself after `yarn build`: the
 * build writes build-info.json last, and when it names another build than the running one, the extension reloads
 * from the folder. Store installs never do this. While the service worker runs it checks every few seconds; an
 * alarm wakes it up to check twice a minute.
 */

const BUILD_INFO_FILE = "build-info.json";
const CHECK_MS = 3000;
const ALARM = "hover-inspector-dev-reload";
/** A build that is still being written is read again before reloading */
const SETTLE_MS = 1500;
/**
 * The build id the extension last reloaded for (extension storage: it survives the reload). A folder whose code and
 * build-info.json do not match (a build that failed half way) is reloaded once, never in a loop.
 */
const RELOADED_FOR_KEY = "devReloadedForBuild";

const runningBuildId = (): string | null => (typeof __HI_BUILD_ID__ === "string" ? __HI_BUILD_ID__ : null);

async function builtOnDisk(): Promise<string | null> {
  try {
    const response = await fetch(chrome.runtime.getURL(BUILD_INFO_FILE), { cache: "no-store" });
    if (!response.ok) return null;
    const info: unknown = await response.json();
    const buildId = typeof info === "object" && info !== null ? (info as Record<string, unknown>).buildId : null;
    return typeof buildId === "string" ? buildId : null;
  } catch {
    // Missing while a build replaces the folder
    return null;
  }
}

let reloading = false;

async function checkForNewBuild() {
  const running = runningBuildId();
  if (reloading || !running) return;
  const onDisk = await builtOnDisk();
  if (!onDisk || onDisk === running) return;
  await new Promise((resolve) => setTimeout(resolve, SETTLE_MS));
  if ((await builtOnDisk()) !== onDisk) return;
  const stored = await chrome.storage.local.get(RELOADED_FOR_KEY).catch(() => ({}) as Record<string, unknown>);
  if (stored[RELOADED_FOR_KEY] === onDisk) return;
  await chrome.storage.local.set({ [RELOADED_FOR_KEY]: onDisk });
  reloading = true;
  console.info(`Hover Inspector: a new build (${onDisk}) is in the folder, reloading`);
  chrome.runtime.reload();
}

export function registerDevReload() {
  if (typeof chrome.management?.getSelf !== "function") return;
  chrome.management
    .getSelf()
    .then((self) => {
      if (self.installType !== "development") return;
      setInterval(() => void checkForNewBuild(), CHECK_MS);
      chrome.alarms.create(ALARM, { periodInMinutes: 0.5 });
      chrome.alarms.onAlarm.addListener((alarm) => {
        if (alarm.name === ALARM) void checkForNewBuild();
      });
      void checkForNewBuild();
    })
    .catch((error) => console.warn("Hover Inspector: could not check for a new build", error));
}
