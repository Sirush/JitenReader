import { Registry } from '../../integration/registry';
import { AutomaticParser } from '../automatic.parser';

export class BunproStoriesParser extends AutomaticParser {
  /** The translation toggle swaps the paragraph's children in place, so no added-node mutation reaches the observer. */
  protected override init(): void {
    const onClick = (event: MouseEvent): void => {
      const block = (event.target as Element).closest?.("[id^='story-block-']");
      const paragraph = block?.querySelector('p');

      if (!paragraph || !(event.target as Element).closest('button')) {
        return;
      }

      requestAnimationFrame(() => {
        Registry.batchController.dismissNode(paragraph);
        this._visibleObserver?.unobserve(paragraph);
        this._visibleObserver?.observe(paragraph);
      });
    };

    document.addEventListener('click', onClick);
    this._disposers.push(() => document.removeEventListener('click', onClick));
  }
}
