import type { BackgroundCommandHandler } from '../background-worker/lib/background-command-handler';
import type { Feature, FeatureImplementation } from '@shared/features/types';
import type { PredefinedHostMeta } from '@shared/host-meta/types';
import type { BackgroundCommand } from '@shared/messages/lib/background-command';

export interface YoutubeTranscriptionDefinitions {
  optionalFeatures: Feature[];
  optionalHosts: PredefinedHostMeta[];
}

export interface YoutubeTranscriptionForeground {
  optionalFeatureImplementations: Record<string, [Feature, new () => FeatureImplementation]>;
}

export interface YoutubeTranscriptionBackground {
  optionalBackgroundHandlers: BackgroundCommandHandler<BackgroundCommand<unknown[], unknown>>[];
  startOptionalBackground: () => void;
}
