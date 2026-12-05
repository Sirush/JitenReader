import { spawn } from 'child_process';
import { zip } from 'zip-a-folder';
import { rimrafSync } from 'rimraf';
import { copyFileSync, cpSync, mkdirSync, readFileSync, writeFileSync } from 'fs';

import { checkChromeBundle } from './check-chrome-bundle.mjs';

const NOTE_FOR_REVIEWERS = `# Notes for reviewers

## Building

Environment:

\`\`\`
os Windows 11
node 22.13.1
npm 10.9.2
\`\`\`

\`\`\`
# Install dependencies
npm i

# Build production Firefox version of the extension to packages/jiten.reader-firefox.xpi
npm run pack firefox
\`\`\`

## YouTube transcription

The Firefox build includes a feature the Chrome build does not: \`src/optional/youtube-transcription/\`.
\`scripts/webpack.mjs\` points the \`@optional\` alias at that folder for Firefox and at
\`src/optional/youtube-transcription-stub/\` otherwise. \`npm run build firefox -- --no-youtube-transcription\`
builds Firefox without it.`;

const fileName = 'jiten.reader';
const source = fileName;
const dist = 'packages';

const runCommand = async (command, args) => {
  await new Promise((resolve, reject) => {
    const executedCommand = spawn(command, args, {
      stdio: 'inherit',
      shell: true,
    });

    executedCommand.on('error', (error) => {
      reject(error);
    });

    executedCommand.on('exit', (code) => {
      if (code === 0) {
        resolve();
      } else {
        reject();
      }
    });
  });
};

const args = process.argv;
const isFirefoxSubmission = args.includes('--ff-submission');
const isPack = args.includes('--pack');
const isWatch = args.includes('--watch');

const isFirefox = args.includes('firefox');
const isChrome = args.includes('chrome') || args.includes('chromium');

const noTarget = !isFirefox && !isChrome;

const buildFirefox = isFirefox || (isPack && noTarget);
const buildChrome = isChrome || (isPack ? noTarget : !isFirefox);

const withoutYoutubeTranscription = args.includes('--no-youtube-transcription');

if (args.includes('--youtube-transcription') && (!buildFirefox || withoutYoutubeTranscription)) {
  console.error('YouTube transcription can only be built for Firefox');

  process.exit(1);
}

if (isWatch && (isPack || isFirefoxSubmission)) {
  console.error('Cannot watch and pack at the same time');

  process.exit(1);
}

if (!isPack && buildFirefox && buildChrome) {
  console.error('Cannot build for multiple targets at the same time');

  process.exit(1);
}

const webpackEnv = {
  chrome: ['--env', 'chrome'],
  firefox: ['--env', 'firefox', ...(withoutYoutubeTranscription ? [] : ['--env', 'youtubeTranscription'])],
};

const build = async (target) => {
  const webpackArgs = ['webpack', '--config', 'scripts/webpack.mjs', ...webpackEnv[target]];

  if (isWatch) {
    webpackArgs.push('--watch');
  }

  await runCommand('npx', webpackArgs);

  if (target === 'chrome') {
    try {
      checkChromeBundle(source);
    } catch (error) {
      console.error(error.message);

      process.exit(1);
    }
  }
};

console.log('Cleaning project...');
rimrafSync(dist);
rimrafSync('submission');

console.log(`${isWatch ? 'Watching' : 'Building'} project...`, {
  Chrome: buildChrome,
  Firefox: buildFirefox,
  'YouTube transcription': buildFirefox && !withoutYoutubeTranscription,
});

if (!isPack) {
  await build(buildFirefox ? 'firefox' : 'chrome');

  console.log('Project built successfully!');

  process.exit(0);
}

console.log('Creating dist directory...');
mkdirSync(dist);

if (buildChrome) {
  console.log('Packaging project for chrome...');
  await build('chrome');
  await zip(source, `${dist}/${fileName}-chromium.zip`);
}

if (buildFirefox) {
  console.log('Packaging project for firefox...');
  await build('firefox');
  await zip(source, `${dist}/${fileName}-firefox.xpi`);
  await createReleaseNotes();
}

copyFileSync(`${source}/LICENSE.md`, `${dist}/LICENSE.md`);

if (isFirefoxSubmission) {
  console.log('Packaging project for firefox submission...');

  mkdirSync(`submission`);

  ['src', 'assets', 'scripts'].forEach((dir) => {
    cpSync(dir, `submission/${dir}`, { recursive: true });
  });

  ['package.json', 'package-lock.json', 'LICENSE.md', 'PRIVACY.md'].forEach((file) => {
    copyFileSync(file, `submission/${file}`);
  });

  writeFileSync('submission/README.md', NOTE_FOR_REVIEWERS);

  await zip('submission', `${dist}/${fileName}-firefox-submission.zip`);
}

function createReleaseNotes() {
  const changeLog = readFileSync('./CHANGELOG.md', 'utf8');
  const lines = changeLog.split('\n');
  const releaseNotes = [];
  let start = false;

  while (lines.length) {
    const line = lines.shift();

    if (line.startsWith('## ')) {
      if (!start) {
        start = true;
        continue;
      } else {
        break;
      }
    }

    if (line.trim() === '') {
      continue;
    }

    // Remove [[#123]] links and [Foo] categories
    const [cleanLine, _] = line.split('[');

    releaseNotes.push(cleanLine.trim());
  }

  const releaseNotesText = releaseNotes.join('\n');

  writeFileSync(`${dist}/CURRENT_VERSION.md`, releaseNotesText);

  console.log('Release notes for current version created');
}
