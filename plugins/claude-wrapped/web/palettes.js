// One vivid palette per slide id. Plain data: inlined first in the page and read by tests/palettes.test.mjs.
// ink = labels on bg (>= 4.5:1, also on both blobs), accent = hero number on bg (>= 3:1, it is >= 24 px).
var PALETTES = [
  { id: 'intro', bg: '#ff5a1f', ink: '#1a0b2e', accent: '#ffffff', blobA: '#c6f432', blobB: '#c9a7ff' },
  { id: 'tokens', bg: '#ff2e88', ink: '#1a0b2e', accent: '#ffffff', blobA: '#ffd60a', blobB: '#5ce1e6' },
  { id: 'cost', bg: '#006d77', ink: '#ffffff', accent: '#ffd60a', blobA: '#0b3d91', blobB: '#5b21ff' },
  { id: 'code', bg: '#ffd60a', ink: '#1a0b2e', accent: '#5b21ff', blobA: '#ff8fc7', blobB: '#7ee8fa' },
  { id: 'projects', bg: '#2b59ff', ink: '#ffffff', accent: '#ffd60a', blobA: '#8a00c2', blobB: '#0b1a66' },
  { id: 'model', bg: '#c6f432', ink: '#1a0b2e', accent: '#e0005a', blobA: '#ff9a3d', blobB: '#9ad0ff' },
  { id: 'tools', bg: '#c2188b', ink: '#ffffff', accent: '#ffd60a', blobA: '#5b0a91', blobB: '#3a0ca3' },
  { id: 'rhythm', bg: '#1b1464', ink: '#ffffff', accent: '#ffd60a', blobA: '#5b21ff', blobB: '#c2188b' },
  { id: 'streak', bg: '#ff3b30', ink: '#1a0b2e', accent: '#ffffff', blobA: '#ffd60a', blobB: '#c9a7ff' },
  { id: 'persona', bg: '#7b2ff7', ink: '#ffffff', accent: '#c6f432', blobA: '#2a0f8f', blobB: '#e0005a' },
  { id: 'prompts', bg: '#4cc9ff', ink: '#1a0b2e', accent: '#5b21ff', blobA: '#ffd60a', blobB: '#ff9ad5' },
  { id: 'versus', bg: '#ff9f1c', ink: '#1a0b2e', accent: '#3a0ca3', blobA: '#ff5ab0', blobB: '#9ad0ff' },
  { id: 'recap', bg: '#b79cff', ink: '#1a0b2e', accent: '#3a0ca3', blobA: '#ff9a3d', blobB: '#c6f432' },
];
