// Builds an unsigned Windows copy of the overlay into dist/.
// Run with: npm run package
const path = require('path');
const { packager } = require('@electron/packager');

const root = path.join(__dirname, '..');

packager({
  dir: root,
  name: 'Overlay Video Player',
  executableName: 'ovp', // the program file is ovp.exe; the name above is what Windows shows
  platform: 'win32',
  arch: 'x64',
  out: path.join(root, 'dist'),
  overwrite: true,
  asar: false, // keep the files readable
  icon: path.join(root, 'assets', 'icon.ico'),
  ignore: [
    /^\/(docs|logs|dist|out|scripts|node_modules|\.git|\.github)(\/|$)/, // no runtime dependencies to bundle
    /^\/(config\.json.*|\.gitattributes|\.gitignore|\.env.*|package-lock\.json)$/,
    /\.log$/
  ]
}).then((paths) => {
  console.log(`Built: ${paths.join(', ')}`);
}).catch((e) => {
  console.error(e);
  process.exit(1);
});
