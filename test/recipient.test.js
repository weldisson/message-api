import assert from 'node:assert/strict';
import test from 'node:test';
import { normalizeRecipient, RecipientError, resolveRecipientJid } from '../lib/recipient.js';

const silentLogger = { warn() {} };

function mockSocket({ exists = true, lid = '123456789012345@lid', lidError = null } = {}) {
  const calls = [];
  return {
    calls,
    async onWhatsApp(jid) {
      calls.push(['onWhatsApp', jid]);
      return [{ jid, exists }];
    },
    signalRepository: {
      lidMapping: {
        async getLIDForPN(jid) {
          calls.push(['getLIDForPN', jid]);
          if (lidError) throw lidError;
          return lid;
        }
      }
    }
  };
}

test('normaliza telefone formatado para JID de telefone', () => {
  assert.deepEqual(normalizeRecipient('+55 (11) 99999-9999'), {
    jid: '5511999999999@s.whatsapp.net',
    kind: 'phone',
    requestedJid: '5511999999999@s.whatsapp.net'
  });
});

test('resolve telefone para LID antes do envio', async () => {
  const sock = mockSocket();
  const result = await resolveRecipientJid('5511999999999', sock, silentLogger);

  assert.equal(result.jid, '123456789012345@lid');
  assert.equal(result.requestedJid, '5511999999999@s.whatsapp.net');
  assert.equal(result.lidResolved, true);
  assert.deepEqual(sock.calls, [
    ['onWhatsApp', '5511999999999@s.whatsapp.net'],
    ['getLIDForPN', '5511999999999@s.whatsapp.net']
  ]);
});

test('usa JID de telefone como fallback quando não há LID', async () => {
  const result = await resolveRecipientJid('5511999999999@s.whatsapp.net', mockSocket({ lid: null }), silentLogger);

  assert.equal(result.jid, '5511999999999@s.whatsapp.net');
  assert.equal(result.lidResolved, false);
});

test('usa JID de telefone como fallback quando a resolução LID falha', async () => {
  const result = await resolveRecipientJid(
    '5511999999999',
    mockSocket({ lidError: new Error('usync failed') }),
    silentLogger
  );

  assert.equal(result.jid, '5511999999999@s.whatsapp.net');
  assert.equal(result.lidResolved, false);
});

test('preserva JID LID já informado sem consultar telefone', async () => {
  const sock = mockSocket();
  const result = await resolveRecipientJid('123456789012345@lid', sock, silentLogger);

  assert.equal(result.jid, '123456789012345@lid');
  assert.equal(result.kind, 'lid');
  assert.deepEqual(sock.calls, []);
});

test('preserva grupo informado por JID e por ID legado', async () => {
  const sock = mockSocket();

  assert.equal((await resolveRecipientJid('123456789-987654321@g.us', sock, silentLogger)).jid, '123456789-987654321@g.us');
  assert.equal((await resolveRecipientJid('123456789-987654321', sock, silentLogger)).jid, '123456789-987654321@g.us');
  assert.deepEqual(sock.calls, []);
});

test('rejeita número inexistente no WhatsApp', async () => {
  await assert.rejects(
    resolveRecipientJid('5511999999999', mockSocket({ exists: false }), silentLogger),
    (error) => error instanceof RecipientError && error.code === 'recipient_not_found' && error.statusCode === 400
  );
});

test('rejeita destino inválido', () => {
  assert.throws(() => normalizeRecipient('abc'), RecipientError);
  assert.throws(() => normalizeRecipient('123@servidor-invalido'), RecipientError);
});
