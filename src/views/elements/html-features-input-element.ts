import { createElement } from '@shared/dom/create-element';
import { FEATURES } from '@shared/features/features';
import { Feature } from '@shared/features/types';
import { getJitenPlusTier } from '@shared/jiten/get-jiten-plus-tier';
import { CheckboxListInput } from './lib/checkbox-list.input';

const JITEN_PLUS_URL = 'https://jiten.moe/jiten-plus';
const UNAVAILABLE_OPACITY = '0.5';

export class HTMLFeaturesInputElement extends CheckboxListInput<Feature> {
  protected allowInspect = false;
  protected invertList = false;

  protected getRows(): Feature[] {
    return FEATURES;
  }

  protected renderList(): void {
    super.renderList();

    const jitenPlusFeatures = FEATURES.filter((feature) => feature.requiresJitenPlus);

    for (const feature of jitenPlusFeatures) {
      this.addJitenPlusNote(feature);
    }

    if (jitenPlusFeatures.length) {
      void this.disableWithoutJitenPlus(jitenPlusFeatures);
    }
  }

  private labelsOf(feature: Feature): HTMLLabelElement[] {
    return Array.from(this.querySelectorAll<HTMLLabelElement>(`label[for="${feature.id}"]`));
  }

  private addJitenPlusNote(feature: Feature): void {
    const [nameLabel] = this.labelsOf(feature);

    nameLabel?.after(
      createElement('div', {
        style: { fontSize: '0.85em' },
        children: [
          {
            tag: 'a',
            innerText: 'Jiten+ only',
            attributes: { href: JITEN_PLUS_URL, target: '_blank', rel: 'noopener' },
          },
        ],
      }),
    );
  }

  /** Only a tier the server reported as "none" disables the option; an unknown tier leaves it usable. */
  private async disableWithoutJitenPlus(features: Feature[]): Promise<void> {
    if ((await getJitenPlusTier()) !== 'none') {
      return;
    }

    for (const feature of features) {
      this._checkboxes[feature.id].disabled = true;
      this.labelsOf(feature).forEach((label) => (label.style.opacity = UNAVAILABLE_OPACITY));
    }
  }
}
