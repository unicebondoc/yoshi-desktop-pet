#!/usr/bin/env node
'use strict';

/**
 * generate-sprites.js
 *
 * Yoshi's dino sprites are generated at runtime in the renderer using the
 * HTML5 Canvas API — no PNG files needed!
 *
 * This script exists for reference and to create the assets directory.
 * Run with: node scripts/generate-sprites.js
 */

const path = require('path');
const fs   = require('fs');

const ASSETS = path.join(__dirname, '../src/assets');
const SPRITES = path.join(ASSETS, 'sprites');

[ASSETS, SPRITES].forEach(dir => {
  if (!fs.existsSync(dir)) {
    fs.mkdirSync(dir, { recursive: true });
    console.log('Created', dir);
  }
});

// Generate the tray icon using the same pure-JS encoder used at runtime
const { generateDinoIconBuffer } = require('../src/main/icon-generator');
const iconPath = path.join(ASSETS, 'tray-icon.png');
fs.writeFileSync(iconPath, generateDinoIconBuffer(22));
console.log('✓ Wrote', iconPath);

// Write the same icon at 512x512 as a placeholder app icon (for electron-builder)
const appIconPath = path.join(ASSETS, 'app-icon.png');
fs.writeFileSync(appIconPath, generateDinoIconBuffer(512));
console.log('✓ Wrote', appIconPath);

console.log('\nAll assets ready.');
console.log('Dino sprites are generated at runtime — no pre-built PNGs needed!');
