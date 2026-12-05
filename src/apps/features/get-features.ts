import { optionalFeatureImplementations } from '@optional/foreground';
import { getConfiguration } from '@shared/configuration/get-configuration';
import { CRUNCHYROLL, READER_MODE } from '@shared/features/features';
import { Feature, FeatureImplementation } from '@shared/features/types';
import { matchUrl } from '@shared/match-url';
import { CrunchyrollFeature } from './crunchyroll-com.feature';
import { ReaderModeFeature } from './reader-mode.feature';

export async function getFeatures(): Promise<FeatureImplementation[]> {
  const isMainFrame = window === window.top;
  const enabledFeatures = await getConfiguration('enabledFeatures');
  const features: Record<string, [Feature, new () => FeatureImplementation]> = {
    [CRUNCHYROLL.id]: [CRUNCHYROLL, CrunchyrollFeature],
    [READER_MODE.id]: [READER_MODE, ReaderModeFeature],
    ...optionalFeatureImplementations,
  };
  const active: FeatureImplementation[] = [];

  for (const featureId of enabledFeatures) {
    const feature = features[featureId];

    if (!feature) {
      continue;
    }

    const [featureDef, featureClass] = feature;

    if (!featureDef.allFrames && !isMainFrame) {
      continue;
    }

    const hostDef = featureDef.host;
    const host = Array.isArray(hostDef) ? hostDef : [hostDef];

    const isActive = feature && host.some((h) => matchUrl(h, window.location.href));

    if (isActive) {
      active.push(new featureClass());
    }
  }

  return active;
}
