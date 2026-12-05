import { getConfiguration } from '@shared/configuration/get-configuration';
import { getURL } from '@shared/extension/get-url';
import { readStorage } from '@shared/extension/read-storage';
import { writeStorage } from '@shared/extension/write-storage';
import { TranscriptLine } from '../commands';
import { TRANSCRIPT_LINE_CLASS } from '../transcript-line';

const ROOT_ID = 'jiten-transcript';
const OVERLAY_ID = 'jiten-transcript-overlay';
const STYLE_ID = 'jiten-transcript-style';
const PLACEMENT_KEY = 'youtubeTranscriptPlacement';
const SCALE_KEY = 'youtubeTranscriptScale';
const CONSENT_TEXT =
  "Transcribing sends this video's audio, ID, title, and channel name to Jiten. " +
  'The audio is deleted once the subtitles are ready. The generated subtitles are kept on your Jiten account.';
const AUTO_SEND_KEY = 'youtubeTranscriptAutoAsbplayer';
const SCALE_STEP = 0.1;
const MIN_SCALE = 0.5;
const MAX_SCALE = 2.5;
const BELOW_PLAYER = ['ytd-watch-flexy #below', 'ytd-watch-grid #below'];
const PLAYER_CONTAINER = ['#player-container-id', 'ytm-player-container', '#player'];
const PLAYER = '#movie_player';

/** The player pauses, seeks or goes fullscreen on these; they are stopped at the subtitle so selecting or clicking a word does none of that. */
const PLAYER_GESTURES = ['click', 'dblclick', 'mousedown', 'mouseup', 'pointerdown', 'pointerup'];

type Placement = 'below' | 'video';
export type ToolId = 'placement' | 'download' | 'asbplayer';

const CSS = `
  #${ROOT_ID} { margin: 12px 0; padding: 12px 16px; border-radius: 12px; box-sizing: border-box;
    background: var(--jiten-bg, #181818); color: #fff; font-family: inherit; }
  #${ROOT_ID} .jiten-transcript-bar, #${ROOT_ID} .jiten-transcript-tools { display: flex; flex-wrap: wrap;
    align-items: center; gap: 12px; font-size: 14px; line-height: 1.4; }
  #${ROOT_ID} .jiten-transcript-tools { margin-top: 12px; }
  #${ROOT_ID} .jiten-transcript-brand { display: flex; align-items: center; gap: 8px; font-weight: 600; }
  #${ROOT_ID} .jiten-transcript-brand img { width: 24px; height: 24px; }
  #${ROOT_ID} .jiten-transcript-status { flex: 1 1 12em; min-width: 0; }
  #${ROOT_ID} button { font: inherit; font-weight: 600; border-radius: 6px; padding: 8px 16px; min-height: 40px;
    cursor: pointer; color: #fff; background: transparent; border: 1px solid #fff; }
  #${ROOT_ID} button.jiten-transcript-primary { color: #181818; background: var(--jiten-accent, #D8B9FA);
    border-color: transparent; }
  #${ROOT_ID} .jiten-transcript-auto { display: flex; align-items: center; gap: 8px; min-height: 40px;
    cursor: pointer; }
  #${ROOT_ID} .jiten-transcript-auto input { width: 18px; height: 18px; margin: 0;
    accent-color: var(--jiten-accent, #D8B9FA); }
  #${ROOT_ID} .jiten-transcript-auto input:focus-visible { outline: 2px solid #fff; outline-offset: 2px; }
  #${ROOT_ID} .jiten-transcript-consent { margin-top: 12px; font-size: 14px; line-height: 1.5; }
  #${ROOT_ID} .jiten-transcript-consent p { margin: 0 0 12px; max-width: 85ch; outline: none; }
  #${ROOT_ID} .jiten-transcript-consent button { margin-right: 12px; }
  #${ROOT_ID} button:disabled { opacity: 0.45; cursor: default; }
  #${ROOT_ID} button:focus-visible { outline: 2px solid #fff; outline-offset: 2px; }
  #${ROOT_ID} .jiten-transcript-progress { margin-top: 12px; height: 4px; border-radius: 2px; background: #6a6a6a;
    overflow: hidden; }
  #${ROOT_ID} .jiten-transcript-progress > div { height: 100%; width: 0; background: var(--jiten-accent, #D8B9FA);
    transition: width 1s linear; }
  #${ROOT_ID} > .jiten-transcript-lines { margin-top: 12px; min-height: 66px; font-size: 22px; line-height: 1.5;
    overflow-wrap: anywhere; }
  #${ROOT_ID} [hidden] { display: none; }
  #${OVERLAY_ID} { position: absolute; left: 0; right: 0; bottom: 72px; z-index: 45; display: flex;
    justify-content: center; padding: 0 5%; box-sizing: border-box; pointer-events: none; }
  #${OVERLAY_ID} .jiten-transcript-lines { pointer-events: auto; user-select: text; cursor: text; max-width: 100%;
    padding: 4px 12px; border-radius: 4px; background: rgba(8, 8, 8, 0.75); color: #fff; text-align: center;
    font-size: calc(clamp(14px, 1.6vw, 32px) * var(--jiten-caption-scale, 1)); line-height: 1.5;
    overflow-wrap: anywhere; }
  #${ROOT_ID} .jiten-transcript-size { display: flex; align-items: center; gap: 8px; }
  #${ROOT_ID} .jiten-transcript-size button { min-width: 40px; padding: 8px; }
  #${OVERLAY_ID} .jiten-transcript-lines:empty, #${OVERLAY_ID} .jiten-transcript-lines[hidden] { display: none; }
  @media (prefers-reduced-motion: reduce) {
    #${ROOT_ID} .jiten-transcript-progress > div { transition: none; }
  }
`;

const findFirst = (selectors: string[]): Element | undefined => {
  for (const selector of selectors) {
    const element = document.querySelector(selector);

    if (element) {
      return element;
    }
  }

  return undefined;
};

const createButton = (onClick: () => void, className?: string): HTMLButtonElement => {
  const button = document.createElement('button');

  button.type = 'button';
  button.className = className ?? '';
  button.addEventListener('click', onClick);

  return button;
};

export class TranscriptView {
  public onTool?: (tool: Exclude<ToolId, 'placement'>) => void;

  private readonly root = document.createElement('section');
  private readonly overlay = document.createElement('div');
  private readonly lines = document.createElement('div');
  private readonly status = document.createElement('span');
  private readonly progress = document.createElement('div');
  private readonly progressFill = document.createElement('div');
  private readonly tools = document.createElement('div');
  private readonly primary = createButton(() => this.action?.(), 'jiten-transcript-primary');
  private readonly placementButton = createButton(() => this.togglePlacement());
  private readonly downloadButton = createButton(() => this.onTool?.('download'));
  private readonly asbplayerButton = createButton(() => this.onTool?.('asbplayer'));
  private readonly sizeControls = document.createElement('span');
  private readonly smallerButton = createButton(() => this.changeScale(-SCALE_STEP));
  private readonly largerButton = createButton(() => this.changeScale(SCALE_STEP));
  private readonly consent = document.createElement('div');
  private readonly consentText = document.createElement('p');
  private readonly confirmButton = createButton(
    () => this.answerConsent(true),
    'jiten-transcript-primary',
  );
  private readonly cancelButton = createButton(() => this.answerConsent(false));
  private consentAnswer?: (accepted: boolean) => void;
  private readonly autoSendLabel = document.createElement('label');
  private readonly autoSendBox = document.createElement('input');
  private hasLines = false;
  private asbplayerAvailable = false;
  private asbplayerActive = false;
  private placement: Placement = 'below';
  private scale = 1;
  private shownLineId?: string;
  private action?: () => void;

  public constructor() {
    const bar = document.createElement('div');
    const brand = document.createElement('span');
    const logo = document.createElement('img');

    this.root.id = ROOT_ID;
    this.root.setAttribute('aria-label', 'Jiten transcript');
    this.overlay.id = OVERLAY_ID;
    bar.className = 'jiten-transcript-bar';
    brand.className = 'jiten-transcript-brand';
    logo.src = getURL('assets/48.png');
    logo.alt = '';
    brand.append(logo, 'Jiten');
    this.status.className = 'jiten-transcript-status';
    this.status.setAttribute('role', 'status');
    this.progress.className = 'jiten-transcript-progress';
    this.progress.setAttribute('role', 'progressbar');
    this.progress.setAttribute('aria-label', 'Transcription progress');
    this.progress.setAttribute('aria-valuemin', '0');
    this.progress.setAttribute('aria-valuemax', '100');
    this.progress.append(this.progressFill);
    this.tools.className = 'jiten-transcript-tools';
    this.downloadButton.textContent = 'Download Subtitles';
    this.asbplayerButton.textContent = 'Send to asbplayer';
    this.asbplayerButton.hidden = true;
    this.sizeControls.className = 'jiten-transcript-size';
    this.sizeControls.setAttribute('role', 'group');
    this.sizeControls.setAttribute('aria-label', 'Subtitle size');
    this.smallerButton.textContent = '−';
    this.smallerButton.title = 'Decrease subtitle size';
    this.smallerButton.setAttribute('aria-label', 'Decrease subtitle size');
    this.largerButton.textContent = '+';
    this.largerButton.title = 'Increase subtitle size';
    this.largerButton.setAttribute('aria-label', 'Increase subtitle size');
    this.sizeControls.append('Size:', this.smallerButton, this.largerButton);
    this.autoSendBox.type = 'checkbox';
    this.autoSendBox.addEventListener('change', () => {
      void writeStorage(AUTO_SEND_KEY, String(this.autoSendBox.checked));

      if (this.autoSendBox.checked) {
        this.onTool?.('asbplayer');
      }
    });
    this.autoSendLabel.className = 'jiten-transcript-auto';
    this.autoSendLabel.append(this.autoSendBox, 'Always send to asbplayer');
    this.tools.append(
      this.placementButton,
      this.sizeControls,
      this.downloadButton,
      this.asbplayerButton,
      this.autoSendLabel,
    );
    this.lines.className = 'jiten-transcript-lines';
    this.lines.lang = 'ja';
    PLAYER_GESTURES.forEach((name) =>
      this.lines.addEventListener(name, (event) => event.stopPropagation()),
    );
    this.consent.className = 'jiten-transcript-consent';
    this.consent.hidden = true;
    this.consent.setAttribute('role', 'group');
    this.consent.setAttribute('aria-label', 'Confirm transcription');
    this.consentText.textContent = CONSENT_TEXT;
    this.consentText.tabIndex = -1;
    this.confirmButton.textContent = 'Transcribe';
    this.cancelButton.textContent = 'Cancel';
    this.consent.append(this.consentText, this.confirmButton, this.cancelButton);
    bar.append(brand, this.status, this.primary);
    this.root.append(bar, this.consent, this.progress, this.tools, this.lines);
    this.setProgress(undefined);
    this.setHasLines(false);
    void this.applySettings();
  }

  /** YouTube rebuilds the watch page on navigation, so the caller re-runs this until it returns true and again after each navigation. */
  public mount(): boolean {
    if (!document.getElementById(STYLE_ID)) {
      const style = document.createElement('style');

      style.id = STYLE_ID;
      style.textContent = CSS;
      document.head.append(style);
    }

    this.placeLines();

    if (this.root.isConnected) {
      return true;
    }

    const below = findFirst(BELOW_PLAYER);

    if (below) {
      below.prepend(this.root);

      return true;
    }

    const container = findFirst(PLAYER_CONTAINER);

    container?.after(this.root);

    return !!container;
  }

  public unmount(): void {
    this.root.remove();
    this.overlay.remove();
  }

  /** Resolves false when the question is withdrawn, which happens on navigation to another video. */
  public askConsent(): Promise<boolean> {
    this.answerConsent(false);
    this.primary.hidden = true;
    this.consent.hidden = false;
    this.consentText.focus();

    return new Promise((resolve) => {
      this.consentAnswer = resolve;
    });
  }

  public answerConsent(accepted: boolean): void {
    this.consent.hidden = true;
    this.consentAnswer?.(accepted);
    this.consentAnswer = undefined;
  }

  public setStatus(text: string): void {
    this.status.textContent = text;
  }

  public setAction(label: string | undefined, action?: () => void): void {
    this.action = action;
    this.primary.hidden = !label;
    this.primary.textContent = label ?? '';
  }

  public setProgress(fraction: number | undefined): void {
    const percent = Math.round(Math.min(Math.max(fraction ?? 0, 0), 1) * 100);

    this.progress.hidden = fraction === undefined;
    this.progress.setAttribute('aria-valuenow', String(percent));
    this.progressFill.style.width = `${percent}%`;
  }

  public get autoSendToAsbplayer(): boolean {
    return this.asbplayerAvailable && this.autoSendBox.checked;
  }

  public setHasLines(hasLines: boolean): void {
    this.hasLines = hasLines;
    this.tools.hidden = !hasLines;
    this.placeLines();
  }

  public setAsbplayerAvailable(available: boolean): void {
    this.asbplayerAvailable = available;
    this.asbplayerButton.hidden = !available;
    this.autoSendLabel.hidden = !available;
  }

  /** While asbplayer shows this transcript on the video, the on-video caption is left to it so two captions never overlap. */
  public setAsbplayerActive(active: boolean): void {
    this.asbplayerActive = active;
    this.placeLines();
  }

  public setLine(line: TranscriptLine | undefined): void {
    if (line?.id === this.shownLineId) {
      return;
    }

    this.shownLineId = line?.id;
    this.lines.replaceChildren();

    if (line) {
      const element = document.createElement('div');

      element.className = TRANSCRIPT_LINE_CLASS;
      element.textContent = line.text;
      this.lines.append(element);
    }
  }

  private togglePlacement(): void {
    this.placement = this.placement === 'below' ? 'video' : 'below';
    this.placeLines();
    void writeStorage(PLACEMENT_KEY, this.placement);
  }

  private changeScale(delta: number): void {
    this.applyScale(this.scale + delta);
    void writeStorage(SCALE_KEY, String(this.scale));
  }

  private applyScale(scale: number): void {
    this.scale = Math.round(Math.min(Math.max(scale, MIN_SCALE), MAX_SCALE) * 10) / 10;
    this.overlay.style.setProperty('--jiten-caption-scale', String(this.scale));
    this.smallerButton.disabled = this.scale <= MIN_SCALE;
    this.largerButton.disabled = this.scale >= MAX_SCALE;
  }

  /** The overlay lives inside the player element so it stays visible in fullscreen, where only that element's subtree is drawn. */
  private placeLines(): void {
    const onVideo = this.placement === 'video';
    const player = onVideo && !this.asbplayerActive ? document.querySelector(PLAYER) : null;

    this.sizeControls.hidden = !onVideo || this.asbplayerActive;
    this.placementButton.textContent = onVideo ? 'Show Below Video' : 'Show on Video';
    this.lines.hidden = !this.hasLines || (onVideo && this.asbplayerActive);

    if (!player) {
      this.overlay.remove();

      if (this.lines.parentElement !== this.root) {
        this.root.append(this.lines);
      }

      return;
    }

    if (this.overlay.parentElement !== player) {
      player.append(this.overlay);
    }

    if (this.lines.parentElement !== this.overlay) {
      this.overlay.append(this.lines);
    }
  }

  private async applySettings(): Promise<void> {
    this.root.style.setProperty('--jiten-bg', await getConfiguration('themeBgColour'));
    this.root.style.setProperty('--jiten-accent', await getConfiguration('themeAccentColour'));
    this.placement = (await readStorage(PLACEMENT_KEY, 'below')) === 'video' ? 'video' : 'below';
    this.applyScale(Number(await readStorage(SCALE_KEY, '1')) || 1);
    this.autoSendBox.checked = (await readStorage(AUTO_SEND_KEY, 'false')) === 'true';
    this.placeLines();
  }
}
