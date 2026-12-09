import { resolve } from 'path';
import { globSync } from 'glob';
import CopyPlugin from 'copy-webpack-plugin';
import ForkTsCheckerPlugin from 'fork-ts-checker-webpack-plugin';
import { transformManifest } from './transform-manifest.mjs';

const __dirname = import.meta.dirname;

const scripts = globSync(['src/background-worker/*.ts', 'src/apps/*.ts', 'src/views/*.ts']).reduce(
  (curr, item) => {
    const fileName = './' + item.replace(/\\/g, '/');
    const partials = fileName.split('/');
    const name = partials.pop().split('.').shift();

    return Object.assign(curr, {
      [name]: {
        import: fileName,
        filename: `js/${name}.js`,
      },
    });
  },
  {},
);

const styles = globSync(['src/styles/*.scss', 'src/views/**/*.scss']).reduce((curr, item) => {
  const fileName = './' + item.replace(/\\/g, '/');
  const partials = fileName.split('/');
  const name = partials.pop().split('.').shift();

  return Object.assign(curr, {
    [`style_${name}`]: fileName,
  });
}, {});

/** Changelog entries marked "(Firefox only)" describe features the Chrome package does not contain, so they are left out of it. */
const withoutFirefoxOnlyLines = (content) =>
  content
    .toString()
    .split('\n')
    .filter((line) => !line.includes('(Firefox only)'))
    .join('\n');

const optionalEntries = (env) =>
  env.youtubeTranscription
    ? globSync('src/optional/youtube-transcription/entries/*.ts').reduce((curr, item) => {
        const fileName = './' + item.replaceAll('\\', '/');
        const name = fileName.split('/').pop().split('.').shift();

        return Object.assign(curr, { [name]: { import: fileName, filename: `js/${name}.js` } });
      }, {})
    : {};

const optionalDirectory = (env) =>
  resolve(__dirname, `../src/optional/youtube-transcription${env.youtubeTranscription ? '' : '-stub'}`);

const assertValidEnv = (env) => {
  if (env.youtubeTranscription && !env.firefox) {
    throw new Error('youtubeTranscription can only be built for Firefox');
  }

  return env;
};

export default (env = {}) => ({
  mode: 'none',
  entry: { ...scripts, ...styles, ...optionalEntries(assertValidEnv(env)) },
  resolve: {
    extensions: ['.tsx', '.ts', '.js', '.json'],
    extensionAlias: {
      '.ts': ['.js', '.ts'],
      '.cts': ['.cjs', '.cts'],
      '.mts': ['.mjs', '.mts'],
    },
    alias: {
      '@shared': resolve(__dirname, '../src/shared'),
      '@styles': resolve(__dirname, '../src/styles'),
      '@optional': optionalDirectory(env),
    },
  },
  plugins: [
    env.typeCheck && new ForkTsCheckerPlugin({
      typescript: {
        configFile: resolve(__dirname, '../tsconfig.json'),
      },
    }),
    new CopyPlugin({
      patterns: [
        { from: 'assets', to: 'assets' },
        {
          from: 'src/views/*.html',
          to: 'views/[name][ext]',
          transform: (content) => (env.firefox ? content : withoutFirefoxOnlyLines(content)),
        },
        { from: 'node_modules/pdfjs-dist/build/pdf.min.mjs', to: 'vendor/pdf.min.mjs' },
        { from: 'node_modules/pdfjs-dist/build/pdf.worker.min.mjs', to: 'vendor/pdf.worker.min.mjs' },
        { from: 'node_modules/pdfjs-dist/cmaps', to: 'vendor/cmaps' },
        {
          from: 'src/manifest.json',
          to: '[name][ext]',
          transform: (content) => transformManifest(content, env),
        },
        { from: 'LICENSE.md', to: '[name][ext]' },
        { from: 'PRIVACY.md', to: '[name][ext]' },
      ],
    }),
  ].filter(Boolean),
  module: {
    rules: [
      {
        test: /\.scss$/,
        type: 'asset/resource',
        use: [
          {
            loader: 'sass-loader',
            options: {
              sassOptions: { style: 'expanded' },
            },
          },
        ],
        generator: { filename: 'css/[name].css' },
      },
      {
        test: /.([cm]?ts|tsx)$/,
        exclude: /node_modules/,
        use: [
          {
            loader: 'ts-loader',
            options: {
              transpileOnly: true,
              // Keep comments through transpilation so the /* webpackIgnore: true */ marker on the
              // pdfjs dynamic import survives for webpack to honour (tsconfig sets removeComments).
              compilerOptions: {
                removeComments: false,
              },
            },
          },
        ],
      },
    ],
  },
  output: {
    path: resolve(__dirname, '../jiten.reader'),
    clean: true,
  },
  optimization: {
    minimize: false,
  },
  devtool: env.sourceMap && 'source-map',
});
