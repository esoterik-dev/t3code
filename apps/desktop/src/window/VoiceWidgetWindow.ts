import * as Electron from "electron";

/**
 * The floating Voice Chat widget: a small always-on-top window that remote-controls Voice Chat in
 * the main window. It loads `voice-widget.html` and talks to the main renderer over a
 * BroadcastChannel, so it needs no preload; the main renderer drives it through this module.
 */

const INITIAL_WIDTH = 176;
const INITIAL_HEIGHT = 64;
const BOTTOM_MARGIN = 32;
// Wide enough for the widest layout (Start new chat), in CSS pixels before page zoom.
const CLICK_THROUGH_WIDTH = 380;

let widget: Electron.BrowserWindow | null = null;
let throttledMain: Electron.BrowserWindow | null = null;
// Where the user last left the widget, restored when it opens again during this session.
let lastPosition: { x: number; y: number } | null = null;
/**
 * On Windows and macOS the widget keeps one fixed width and ignores the mouse outside its pill, so
 * those clicks reach the apps underneath. Resizing the window for every layout instead makes the
 * pill jump: the old frame is drawn at the moved window's position until the page repaints.
 * Linux cannot forward mouse moves to an ignoring window, so there it is resized to fit.
 */
let clickThrough = false;

function rememberPosition(window: Electron.BrowserWindow): void {
  const [x = 0, y = 0] = window.getPosition();
  const [width = INITIAL_WIDTH] = window.getSize();
  // Remember the centre so the pill reopens where it was, whatever width it had.
  lastPosition = { x: x + Math.round((width - INITIAL_WIDTH) / 2), y };
}

function live(window: Electron.BrowserWindow | null): window is Electron.BrowserWindow {
  return window !== null && !window.isDestroyed();
}

export function isVoiceWidgetOpen(): boolean {
  return live(widget);
}

function setMainThrottling(main: Electron.BrowserWindow | null, throttled: boolean): void {
  // Voice Chat keeps listening and speaking in the main window while it is hidden behind other
  // apps; timer throttling there would stall silence detection and barge-in.
  if (live(main)) main.webContents.setBackgroundThrottling(throttled);
}

/** Window options for a new widget, placed where the user left it or above the taskbar. */
export function voiceWidgetWindowOptions(input: {
  readonly platform: NodeJS.Platform;
  readonly main: Electron.BrowserWindow | null;
}): Electron.BrowserWindowConstructorOptions {
  const area = input.main
    ? Electron.screen.getDisplayMatching(input.main.getBounds()).workArea
    : Electron.screen.getPrimaryDisplay().workArea;
  const position = lastPosition ?? {
    x: Math.round(area.x + (area.width - INITIAL_WIDTH) / 2),
    y: Math.round(area.y + area.height - INITIAL_HEIGHT - BOTTOM_MARGIN),
  };
  return {
    ...position,
    width: INITIAL_WIDTH,
    height: INITIAL_HEIGHT,
    title: "T3 Code Voice",
    show: false,
    frame: false,
    transparent: true,
    backgroundColor: "#00000000",
    hasShadow: false,
    resizable: false,
    maximizable: false,
    minimizable: false,
    fullscreenable: false,
    skipTaskbar: true,
    alwaysOnTop: true,
    ...(input.platform === "darwin" ? { type: "panel" as const } : {}),
    webPreferences: {
      backgroundThrottling: false,
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
    },
  };
}

/** Shows an open widget again. Returns false when there is none to show. */
export function revealVoiceWidget(): boolean {
  if (!live(widget)) return false;
  widget.showInactive();
  return true;
}

export function attachVoiceWidget(
  window: Electron.BrowserWindow,
  input: {
    readonly url: string;
    readonly platform: NodeJS.Platform;
    readonly main: Electron.BrowserWindow | null;
  },
): boolean {
  widget = window;
  clickThrough = input.platform === "win32" || input.platform === "darwin";
  // `forward` keeps mouse moves coming, so the page can say when the pointer is over the pill.
  if (clickThrough) window.setIgnoreMouseEvents(true, { forward: true });
  window.setAlwaysOnTop(true, input.platform === "darwin" ? "floating" : "screen-saver");
  if (input.platform === "darwin") {
    window.setVisibleOnAllWorkspaces(true, {
      visibleOnFullScreen: true,
      skipTransformProcessType: true,
    });
  }
  window.webContents.on("will-navigate", (event) => event.preventDefault());
  window.webContents.setWindowOpenHandler(() => ({ action: "deny" }));
  window.on("moved", () => {
    if (!window.isDestroyed()) rememberPosition(window);
  });
  window.once("ready-to-show", () => {
    if (!window.isDestroyed()) window.showInactive();
  });
  window.once("closed", () => {
    if (widget === window) widget = null;
    setMainThrottling(throttledMain, true);
    throttledMain = null;
  });
  const main = input.main;
  if (live(main)) {
    throttledMain = main;
    setMainThrottling(main, false);
    // The widget only works through the main window, so it closes with it.
    main.once("closed", () => closeVoiceWidget());
  }
  void window.loadURL(input.url).catch(() => undefined);
  return true;
}

export function closeVoiceWidget(): boolean {
  if (live(widget)) widget.close();
  widget = null;
  return false;
}

let drag: { cursor: Electron.Point; origin: Electron.Point } | null = null;

/**
 * Moves the widget with the cursor while the user drags its frame. The widget drags itself this
 * way instead of with a window drag region, because drag regions ignore CSS cursors and it shows a
 * hand cursor. The cursor is read here in screen coordinates, so page zoom cannot skew the move.
 */
export function dragVoiceWidget(phase: "start" | "move" | "end"): boolean {
  if (!live(widget)) return false;
  const cursor = Electron.screen.getCursorScreenPoint();
  if (phase === "start") {
    const bounds = widget.getBounds();
    drag = { cursor, origin: { x: bounds.x, y: bounds.y } };
    return true;
  }
  if (!drag) return true;
  const bounds = widget.getBounds();
  const x = drag.origin.x + cursor.x - drag.cursor.x;
  const y = drag.origin.y + cursor.y - drag.cursor.y;
  if (phase === "end") drag = null;
  if (bounds.x === x && bounds.y === y) return true;
  // Bounds keep the size fixed; on Windows a bare position change can resize across displays.
  widget.setBounds({ x, y, width: bounds.width, height: bounds.height });
  rememberPosition(widget);
  return true;
}

/** The page reports whether the pointer is over the pill, which then takes the mouse. */
export function setVoiceWidgetPointerInside(inside: boolean): boolean {
  if (!live(widget)) return false;
  if (clickThrough) widget.setIgnoreMouseEvents(!inside, { forward: true });
  return true;
}

/**
 * Resizes around the widget's horizontal centre and bottom edge, so it grows in place. The size
 * comes in CSS pixels; page zoom (shared with the main window, which has the same origin) scales
 * them into window pixels.
 */
export function resizeVoiceWidget(width: number, height: number): boolean {
  if (!live(widget)) return false;
  const zoom = widget.webContents.getZoomFactor();
  const minWidth = clickThrough ? CLICK_THROUGH_WIDTH : 40;
  const nextWidth = Math.round(Math.max(minWidth, Math.min(640, width)) * zoom);
  const nextHeight = Math.round(Math.max(40, Math.min(240, height)) * zoom);
  const bounds = widget.getBounds();
  if (bounds.width === nextWidth && bounds.height === nextHeight) return true;
  widget.setBounds({
    x: Math.round(bounds.x + (bounds.width - nextWidth) / 2),
    y: bounds.y + bounds.height - nextHeight,
    width: nextWidth,
    height: nextHeight,
  });
  return true;
}
