import { defineConfig } from 'vitepress';

// VitePress's default slugify turns "_" into "-", so "## calc_ut" would get
// the anchor #calc-ut. Keep underscores so anchors match function names.
const rSpecial = /[\s~`!@#$%^&*()\-+=[\]{}|\\;:"'“”‘’<>,.?/]+/g;
function slugify(str: string): string {
  return str
    .normalize('NFKD')
    .replace(/[̀-ͯ]/g, '')
    .replace(/[\u0000-\u001f]/g, '')
    .replace(rSpecial, '-')
    .replace(/-{2,}/g, '-')
    .replace(/^-+|-+$/g, '')
    .replace(/^(\d)/, '_$1')
    .toLowerCase();
}

export default defineConfig({
  markdown: { anchor: { slugify }, languageAlias: { mjs: 'js' } },
  title: 'open-ephemeris',
  description: 'Planet positions, houses, ayanamsas, eclipses and rise times for JavaScript and TypeScript. MIT licensed.',
  base: '/open-ephemeris/',
  cleanUrls: true,
  lastUpdated: false,
  srcExclude: ['examples/**', 'README.md'],
  themeConfig: {
    nav: [
      { text: 'Guide', link: '/guide/getting-started' },
      { text: 'Recipes', link: '/recipes/' },
      { text: 'API', link: '/api/' },
      { text: 'Coming from sweph', link: '/migrating' },
    ],
    sidebar: {
      '/guide/': guideSidebar(),
      '/recipes/': recipesSidebar(),
      '/api/': apiSidebar(),
      '/migrating': guideSidebar(),
    },
    socialLinks: [{ icon: 'github', link: 'https://github.com/varun1505/open-ephemeris' }],
    search: { provider: 'local' },
    outline: { level: [2, 3] },
    footer: {
      message: 'MIT licensed. Not affiliated with or endorsed by Astrodienst AG.',
    },
  },
});

function guideSidebar() {
  return [
    {
      text: 'Start here',
      items: [
        { text: 'Getting started', link: '/guide/getting-started' },
        { text: 'Results and errors', link: '/guide/results' },
        { text: 'Coming from sweph', link: '/migrating' },
      ],
    },
    {
      text: 'Concepts',
      items: [
        { text: 'Time: Julian days, UT and TT', link: '/guide/time' },
        { text: 'Bodies', link: '/guide/bodies' },
        { text: 'Calculation flags', link: '/guide/flags' },
        { text: 'Coordinates', link: '/guide/coordinates' },
        { text: 'Sidereal and ayanamsas', link: '/guide/sidereal' },
        { text: 'Houses', link: '/guide/houses' },
        { text: 'Accuracy and differences', link: '/guide/accuracy' },
        { text: 'Swapping the engine', link: '/guide/engine' },
      ],
    },
  ];
}

function recipesSidebar() {
  return [
    {
      text: 'Recipes',
      items: [
        { text: 'Overview', link: '/recipes/' },
        { text: 'Local time to UTC', link: '/recipes/local-time' },
        { text: 'Western natal chart', link: '/recipes/western-chart' },
        { text: 'Vedic chart', link: '/recipes/vedic-chart' },
        { text: 'Vimshottari dasha', link: '/recipes/vimshottari' },
        { text: 'Panchang basics', link: '/recipes/panchang' },
        { text: 'Sunrise, sunset, moonrise', link: '/recipes/rise-set' },
        { text: 'Next eclipse from a place', link: '/recipes/eclipses' },
        { text: 'Transits and ingresses', link: '/recipes/transits' },
        { text: 'Retrograde stations', link: '/recipes/retrograde' },
      ],
    },
  ];
}

function apiSidebar() {
  return [
    {
      text: 'API reference',
      items: [
        { text: 'Overview', link: '/api/' },
        { text: 'Calc and bodies', link: '/api/calc' },
        { text: 'Dates and time', link: '/api/time' },
        { text: 'Ayanamsa and sidereal', link: '/api/ayanamsa' },
        { text: 'Houses', link: '/api/houses' },
        { text: 'Rise, set and horizon', link: '/api/horizon' },
        { text: 'Eclipses and occultations', link: '/api/eclipses' },
        { text: 'Phenomena, nodes, crossings', link: '/api/phenomena' },
        { text: 'Fixed stars', link: '/api/stars' },
        { text: 'Utilities', link: '/api/utilities' },
        { text: 'Settings', link: '/api/settings' },
        { text: 'Engine', link: '/api/engine' },
        { text: 'Constants', link: '/api/constants' },
      ],
    },
  ];
}
