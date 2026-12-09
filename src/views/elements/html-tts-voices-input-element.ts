import { getConfiguration } from '@shared/configuration/get-configuration';
import { createElement } from '@shared/dom/create-element';
import { DOMElementTagOptions } from '@shared/dom/types';
import { getJitenPlusTier } from '@shared/jiten/get-jiten-plus-tier';
import { fetchOwnVoices, fetchVoiceCatalogue } from '@shared/tts/tts-api';
import {
  createOwnVoice,
  getPlayableVoices,
  isOwnVoiceId,
  isSystemVoice,
  LEGACY_VOICES,
  resolveTickedVoices,
  SYSTEM_VOICE_ID,
  toggleVoice,
  TtsVoice,
} from '@shared/tts/voices';
import { VoiceSamplePlayer } from './lib/voice-sample-player';

const JITEN_PLUS_URL = 'https://jiten.moe/jiten-plus';
const MANAGE_VOICES_URL = 'https://jiten.moe/settings/audio';

const SYSTEM_VOICE: TtsVoice = {
  id: SYSTEM_VOICE_ID,
  label: 'System voice',
  gender: null,
  requiresPlus: false,
};

export class HTMLTtsVoicesInputElement extends HTMLElement {
  private _stored: string[] = [];
  private _legacyVoice = '';
  private _catalogue: TtsVoice[] | null = null;
  private _ownVoices: TtsVoice[] = [];
  private _isPlus = true;

  private _checkboxes = new Map<string, HTMLInputElement>();
  private _sampleButtons = new Map<TtsVoice, HTMLButtonElement>();
  private _samples = new VoiceSamplePlayer(() => this.updateSampleButtons());

  public get value(): string[] {
    return this._stored;
  }
  public set value(value: string[]) {
    this._stored = value;
    this.updateCheckboxes();
  }

  public get name(): string {
    return this.getAttribute('name')!;
  }

  private get _voices(): TtsVoice[] | null {
    return this._catalogue && [...this._catalogue, ...this._ownVoices];
  }

  private get _playable(): string[] {
    return getPlayableVoices(resolveTickedVoices(this._stored, this._legacyVoice, this._voices), {
      catalogue: this._voices,
      isPlus: this._isPlus,
    });
  }

  /** Free voices standing in for locked ones show as ticked, so the list matches what is heard. */
  private get _ticked(): string[] {
    const chosen = resolveTickedVoices(this._stored, this._legacyVoice, this._voices);

    return [...new Set([...chosen, ...this._playable])];
  }

  public connectedCallback(): void {
    void this.load();
  }

  public disconnectedCallback(): void {
    this._samples.stop();
  }

  private async load(): Promise<void> {
    this.replaceChildren(
      createElement('p', { attributes: { role: 'status' }, innerText: 'Loading voices…' }),
    );

    const [stored, legacyVoice, catalogue, ownVoices, tier] = await Promise.all([
      getConfiguration('ttsVoices'),
      getConfiguration('ttsVoice'),
      fetchVoiceCatalogue(),
      fetchOwnVoices(),
      getJitenPlusTier(),
    ]);

    this._stored = stored;
    this._legacyVoice = legacyVoice;
    this._catalogue = catalogue;
    this._ownVoices =
      ownVoices ?? stored.filter(isOwnVoiceId).map((id) => createOwnVoice(id, 'My voice'));
    this._isPlus = tier !== 'none';

    this.render();
  }

  private render(): void {
    const catalogue = this._catalogue ?? [];

    this._checkboxes.clear();
    this._sampleButtons.clear();

    this.replaceChildren(
      ...(this._catalogue ? [] : [this.renderLoadError()]),
      ...this.renderGroup(
        'Free voices',
        catalogue.filter((voice) => !voice.requiresPlus),
      ),
      ...this.renderGroup(
        'Jiten+ voices',
        catalogue.filter((voice) => voice.requiresPlus),
        this._isPlus ? undefined : this.renderPlusNote(),
      ),
      ...this.renderGroup(
        'My voices',
        this._ownVoices,
        this.renderLink('Manage on Jiten', MANAGE_VOICES_URL),
      ),
      ...this.renderGroup('Legacy voices', LEGACY_VOICES),
      createElement('div', {
        class: 'tts-group',
        children: [
          { tag: 'div', class: 'tts-columns', children: [this.renderVoice(SYSTEM_VOICE)] },
        ],
      }),
    );

    this.updateCheckboxes();
    this.updateSampleButtons();
  }

  private renderLoadError(): HTMLElement {
    return createElement('div', {
      class: 'tts-group',
      attributes: { role: 'alert' },
      children: [
        { tag: 'p', innerText: 'The new voices could not be loaded.' },
        {
          tag: 'input',
          class: ['button', 'outline'],
          attributes: { type: 'button', value: 'Try again', internal: 'true' },
          handler: () => void this.load(),
        },
      ],
    });
  }

  private renderLink(innerText: string, href: string): DOMElementTagOptions {
    return {
      tag: 'a',
      innerText,
      attributes: { href, target: '_blank', rel: 'noopener' },
    };
  }

  private renderPlusNote(): DOMElementTagOptions {
    return {
      tag: 'span',
      children: [
        {
          tag: 'span',
          innerText: 'Samples are free to play. Using these voices needs ',
        },
        this.renderLink('Jiten+', JITEN_PLUS_URL),
        { tag: 'span', innerText: '.' },
      ],
    };
  }

  private renderGroup(
    title: string,
    voices: TtsVoice[],
    note?: DOMElementTagOptions,
  ): HTMLElement[] {
    if (!voices.length) {
      return [];
    }

    const columns = [
      { title: 'Female', voices: voices.filter(({ gender }) => gender === 'female') },
      { title: 'Male', voices: voices.filter(({ gender }) => gender === 'male') },
      { title: '', voices: voices.filter(({ gender }) => !gender) },
    ].filter((column) => column.voices.length);

    return [
      createElement('div', {
        class: 'tts-group',
        attributes: { role: 'group', 'aria-label': title },
        children: [
          { tag: 'div', class: 'tts-group-title', innerText: title },
          note && { tag: 'div', class: 'tts-group-note', children: [note] },
          {
            tag: 'div',
            class: 'tts-columns',
            children: columns.map((column) => ({
              tag: 'div' as const,
              children: [
                column.title
                  ? { tag: 'div' as const, class: 'tts-column-title', innerText: column.title }
                  : undefined,
                ...column.voices.map((voice) => this.renderVoice(voice)),
              ],
            })),
          },
        ],
      }),
    ];
  }

  private renderVoice(voice: TtsVoice): HTMLElement {
    const isLocked = voice.requiresPlus && !this._isPlus;
    const hasSample = !isLocked || !isOwnVoiceId(voice.id);

    return createElement('div', {
      class: 'tts-voice',
      children: [
        isLocked ? this.renderLockedName(voice) : this.renderCheckbox(voice),
        hasSample && this.renderSampleButton(voice),
      ],
    });
  }

  private renderLockedName({ label }: TtsVoice): DOMElementTagOptions {
    return {
      tag: 'div',
      class: 'tts-voice-locked',
      children: [
        {
          tag: 'a',
          attributes: {
            href: JITEN_PLUS_URL,
            target: '_blank',
            rel: 'noopener',
            'aria-label': `Unlock ${label} with Jiten+`,
          },
          children: [
            { tag: 'i', class: ['fa', 'fa-lock'], attributes: { 'aria-hidden': 'true' } },
            { tag: 'span', innerText: label },
          ],
        },
      ],
    };
  }

  private renderCheckbox({ id, label }: TtsVoice): HTMLElement {
    const inputId = `tts-voice-${id}`;
    const checkbox = createElement('input', {
      id: inputId,
      attributes: { type: 'checkbox', internal: 'true' },
    });

    checkbox.addEventListener('change', (event) => {
      event.stopPropagation();
      this.toggle(id);
    });

    this._checkboxes.set(id, checkbox);

    return createElement('div', {
      class: 'checkbox',
      children: [checkbox, { tag: 'label', attributes: { for: inputId }, innerText: label }],
    });
  }

  private renderSampleButton(voice: TtsVoice): HTMLElement {
    const button = createElement('button', {
      class: 'tts-sample',
      attributes: { type: 'button' },
      children: [{ tag: 'i', attributes: { 'aria-hidden': 'true' } }],
      handler: () => this._samples.toggle(voice.id),
    });

    this._sampleButtons.set(voice, button);

    return button;
  }

  private toggle(id: string): void {
    const locked = new Set(
      (this._voices ?? [])
        .filter(({ requiresPlus }) => requiresPlus && !this._isPlus)
        .map((voice) => voice.id),
    );

    this._stored = toggleVoice(this._ticked, id, locked);

    this.updateCheckboxes();
    this.dispatchEvent(new Event('change'));
  }

  private updateCheckboxes(): void {
    const ticked = this._ticked;
    const playable = isSystemVoice(ticked) ? ticked : this._playable;

    for (const [id, checkbox] of this._checkboxes) {
      checkbox.checked = ticked.includes(id);
      checkbox.disabled = playable.length === 1 && playable[0] === id;
    }
  }

  private updateSampleButtons(): void {
    for (const [{ id, label }, button] of this._sampleButtons) {
      const state = this._samples.getState(id);
      const icon = { loading: ['fa-spinner', 'fa-spin'], playing: ['fa-stop'] };
      const name = state ? `Stop the sample of ${label}` : `Play a sample of ${label}`;

      button.classList.toggle('active', !!state);
      button.title = state ? 'Stop' : 'Play sample';
      button.setAttribute('aria-label', name);
      button.firstElementChild!.className = [
        'fa',
        ...(state ? icon[state] : ['fa-volume-up']),
      ].join(' ');
    }
  }
}
