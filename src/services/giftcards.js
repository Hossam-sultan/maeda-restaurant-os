import crypto from 'node:crypto';
import { now, userError } from '../util.js';
import { audit } from '../db.js';

function newCode() {
  const alphabet = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  let out = '';
  for (let i = 0; i < 10; i++) out += alphabet[crypto.randomInt(alphabet.length)];
  return `${out.slice(0, 5)}-${out.slice(5)}`;
}

export function issueCard(db, { tenant, amountCents, customerId = null, note = '', userId = null, expiresAt = null }) {
  const amount = Math.round(Number(amountCents));
  if (!Number.isFinite(amount) || amount <= 0) throw userError('قيمة الكارت لازم تكون أكبر من صفر', 'The card value has to be more than zero');
  let code = newCode();
  while (db.get('SELECT id FROM gift_cards WHERE code = ?', code)) code = newCode();
  const r = db.run(
    'INSERT INTO gift_cards (tenant_id, code, initial_cents, balance_cents, customer_id, note, active, issued_at, expires_at) VALUES (?,?,?,?,?,?,1,?,?)',
    tenant.id, code, amount, amount, customerId, note, now(), expiresAt,
  );
  audit(db, { tenantId: tenant.id, userId, action: 'giftcard.issue', entity: 'gift_card', entityId: Number(r.lastInsertRowid), detail: `${code} ${amount}` });
  return { id: Number(r.lastInsertRowid), code, balance_cents: amount };
}

export function findCard(db, tenantId, code) {
  return db.get('SELECT * FROM gift_cards WHERE tenant_id = ? AND upper(code) = upper(?)', tenantId, String(code || '').trim());
}

export function cards(db, tenantId) {
  return db.all(
    `SELECT g.*, c.name AS customer_name FROM gift_cards g LEFT JOIN customers c ON c.id = g.customer_id
      WHERE g.tenant_id = ? ORDER BY g.id DESC LIMIT 200`, tenantId,
  );
}

/** Takes money off a card. Returns the amount actually taken. */
export function redeem(db, { tenantId, code, amountCents }) {
  const card = findCard(db, tenantId, code);
  if (!card) throw userError('كارت الهدية مش موجود', 'Gift card not found');
  if (!card.active) throw userError('الكارت موقوف', 'The card is stopped');
  if (card.expires_at && new Date(card.expires_at) < new Date()) throw userError('الكارت منتهي', 'The card has expired');
  const take = Math.min(Math.round(Number(amountCents) || 0), card.balance_cents);
  if (take <= 0) throw userError('رصيد الكارت صفر', 'The card has no balance');
  db.run('UPDATE gift_cards SET balance_cents = balance_cents - ? WHERE id = ?', take, card.id);
  return take;
}

export function cardBalance(db, tenantId, code) {
  const c = findCard(db, tenantId, code);
  return c ? c.balance_cents : null;
}

export function topUp(db, { tenantId, cardId, amountCents, userId = null }) {
  const amount = Math.round(Number(amountCents));
  if (!Number.isFinite(amount) || amount <= 0) throw userError('مبلغ الشحن لازم يكون أكبر من صفر', 'The top-up has to be more than zero');
  const card = db.get('SELECT * FROM gift_cards WHERE id = ? AND tenant_id = ?', cardId, tenantId);
  if (!card) throw userError('كارت الهدية مش موجود', 'Gift card not found');
  db.run('UPDATE gift_cards SET balance_cents = balance_cents + ?, initial_cents = initial_cents + ?, active = 1 WHERE id = ?', amount, amount, cardId);
  audit(db, { tenantId, userId, action: 'giftcard.topup', entity: 'gift_card', entityId: cardId, detail: String(amount) });
  return db.get('SELECT balance_cents FROM gift_cards WHERE id = ?', cardId).balance_cents;
}

export function expiringSoon(db, tenantId, days = 30) {
  const until = new Date(Date.now() + days * 86400000).toISOString();
  return db.all(
    `SELECT * FROM gift_cards WHERE tenant_id = ? AND active = 1 AND balance_cents > 0
       AND expires_at IS NOT NULL AND expires_at <= ? ORDER BY expires_at`, tenantId, until,
  );
}
