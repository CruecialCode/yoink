// External URLs and campaign date boundaries for the homepage showcase.
// evidence: build.md#routes-and-windows, raw/src/app_layout-1e4203d819d6b16d.js

export const LINKS = {
  github: 'https://github.com/emilkowalski/sonner',
  docs: '/getting-started',
  banner: 'https://aiforui.dev/?utm_source=sonner&utm_medium=banner&utm_campaign=dec2026',
  course: 'https://animations.dev/',
  author: 'https://emilkowal.ski/',
};

export const BANNER_WINDOW = {
  openAt: new Date('2026-12-08T06:00:00-08:00').getTime(),
  closeAt: new Date('2026-12-18T23:59:59-08:00').getTime(),
  prelaunchKey: 'aiforui-dec-2026-prelaunch-banner',
  launchKey: 'aiforui-dec-2026-banner',
};

export const POSITIONS = [
  'top-left',
  'top-center',
  'top-right',
  'bottom-left',
  'bottom-center',
  'bottom-right',
];
