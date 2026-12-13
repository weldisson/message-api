export class RecipientError extends Error {
  constructor(message, statusCode = 400, code = 'invalid_recipient') {
    super(message);
    this.name = 'RecipientError';
    this.statusCode = statusCode;
    this.code = code;
  }
}

const PRESERVED_SERVERS = new Set([
  'g.us',
  'lid',
  'hosted.lid',
  'newsletter',
  'broadcast'
]);

function normalizePhoneJid(raw) {
  const [userPart] = raw.split('@');
  const phone = userPart.split(':')[0].replace(/\D/g, '');

  if (!/^\d{8,15}$/.test(phone)) {
    throw new RecipientError('Número de telefone inválido');
  }

  return `${phone}@s.whatsapp.net`;
}

export function normalizeRecipient(rawTo) {
  const raw = rawTo?.toString().trim();

  if (!raw) {
    throw new RecipientError('Parâmetro "to" é obrigatório');
  }

  if (!raw.includes('@')) {
    // IDs legados de grupo são informados como 123456789-123456789.
    if (/^\d+-\d+$/.test(raw)) {
      return { jid: `${raw}@g.us`, kind: 'group', requestedJid: `${raw}@g.us` };
    }

    const jid = normalizePhoneJid(raw);
    return { jid, kind: 'phone', requestedJid: jid };
  }

  const [userPart, server] = raw.split('@');
  if (!userPart || !server) {
    throw new RecipientError('JID de destino inválido');
  }

  if (server === 's.whatsapp.net' || server === 'c.us' || server === 'hosted') {
    const jid = normalizePhoneJid(raw);
    return { jid, kind: 'phone', requestedJid: jid };
  }

  if (PRESERVED_SERVERS.has(server)) {
    return {
      jid: raw,
      kind: server === 'g.us' ? 'group' : server.includes('lid') ? 'lid' : 'other',
      requestedJid: raw
    };
  }

  throw new RecipientError(`Servidor JID não suportado: ${server}`);
}

/**
 * Resolve um destinatário individual para o JID que deve ser usado no envio.
 *
 * Na Baileys 7 as sessões novas são LID-first. Para um número de telefone,
 * confirmamos a existência no WhatsApp e tentamos resolver telefone -> LID.
 * Se a resolução não retornar um LID, mantemos o JID de telefone como fallback,
 * pois ele continua sendo um identificador válido para a biblioteca.
 */
export async function resolveRecipientJid(rawTo, sock, logger = console) {
  const normalized = normalizeRecipient(rawTo);

  if (normalized.kind !== 'phone') {
    return { ...normalized, lidResolved: false };
  }

  if (typeof sock?.onWhatsApp !== 'function') {
    throw new RecipientError('Socket do WhatsApp indisponível para validar o destinatário', 503, 'socket_unavailable');
  }

  const contacts = await sock.onWhatsApp(normalized.jid);
  if (!contacts?.[0]?.exists) {
    throw new RecipientError('Número não está registrado no WhatsApp', 400, 'recipient_not_found');
  }

  const getLIDForPN = sock.signalRepository?.lidMapping?.getLIDForPN;
  if (typeof getLIDForPN !== 'function') {
    logger.warn?.('LID mapping indisponível; usando JID de telefone como fallback');
    return { ...normalized, lidResolved: false };
  }

  try {
    const lidJid = await getLIDForPN.call(sock.signalRepository.lidMapping, normalized.jid);
    if (lidJid?.endsWith('@lid') || lidJid?.endsWith('@hosted.lid')) {
      return {
        ...normalized,
        jid: lidJid,
        kind: 'lid',
        lidResolved: true
      };
    }

    logger.warn?.(`Não foi possível resolver LID para ${normalized.jid}; usando JID de telefone como fallback`);
  } catch (error) {
    logger.warn?.(`Erro ao resolver LID para ${normalized.jid}; usando JID de telefone como fallback: ${error.message}`);
  }

  return { ...normalized, lidResolved: false };
}
