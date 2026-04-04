'use strict';

const keytar = require('keytar');

const SERVICE = 'yoshi-desktop-pet';
const ACCOUNT_API_KEY = 'minimax-api-key';
const ACCOUNT_N8N_SECRET = 'n8n-webhook-secret';

async function getSecret(account) {
  try {
    const v = await keytar.getPassword(SERVICE, account);
    return typeof v === 'string' ? v : '';
  } catch (e) {
    console.warn('[Yoshi] keytar getSecret failed:', e.message);
    return '';
  }
}

async function setSecret(account, value) {
  const trimmed = typeof value === 'string' ? value.trim() : '';
  try {
    if (!trimmed) {
      await keytar.deletePassword(SERVICE, account);
      return;
    }
    await keytar.setPassword(SERVICE, account, trimmed);
  } catch (e) {
    console.warn('[Yoshi] keytar setSecret failed:', e.message);
    throw e;
  }
}

module.exports = {
  ACCOUNT_API_KEY,
  ACCOUNT_N8N_SECRET,
  getSecret,
  setSecret,
};

