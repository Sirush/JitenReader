type FrameEvent =
  | 'jiten-frame-stats-changed'
  | 'jiten-frame-toggle-status-bar'
  | 'jiten-frame-session-touched';

/** Reaches the parent document only from same-origin frames; a no-op anywhere else. */
export function notifyMainFrame(event: FrameEvent, detail?: string): void {
  window.frameElement?.dispatchEvent(
    new CustomEvent(event, { bubbles: true, composed: true, detail }),
  );
}

export function onFrameEvent(event: FrameEvent, handler: (detail: string) => void): void {
  document.addEventListener(event, (e) => handler((e as CustomEvent<string>).detail));
}

/** Readest renders each chapter in a same-origin iframe behind open shadow roots, out of reach of `document`. */
export function getReadestWords(): Element[] {
  return Array.from(document.querySelectorAll('foliate-view'))
    .flatMap((view) => Array.from(view.shadowRoot?.querySelectorAll('foliate-paginator') ?? []))
    .flatMap((paginator) => Array.from(paginator.shadowRoot?.querySelectorAll('iframe') ?? []))
    .flatMap((frame) => Array.from(frame.contentDocument?.querySelectorAll('.jiten-word') ?? []));
}
