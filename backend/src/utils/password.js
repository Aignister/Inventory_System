const crypto = require('crypto');
const AppError = require('./AppError');

const assertPasswordPolicy = (password, email = '') => {
  const pw = String(password ?? '');
  if (pw.length < 8) throw new AppError(400, 'La contraseña debe tener al menos 8 caracteres');
  if (pw.length > 72) throw new AppError(400, 'La contraseña no puede exceder 72 caracteres');
  if (!/[A-Za-z]/.test(pw) || !/\d/.test(pw)) throw new AppError(400, 'La contraseña debe combinar letras y números');
  const local = String(email).split('@')[0].toLowerCase();
  if (local.length >= 4 && pw.toLowerCase().includes(local)) throw new AppError(400, 'La contraseña no puede contener tu correo');
};

const ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnpqrstuvwxyz23456789';
const generateTemporaryPassword = (length = 12) => {
  for (;;) {
    let out = '';
    for (let i = 0; i < length; i++) out += ALPHABET[crypto.randomInt(ALPHABET.length)];
    if (/[A-Z]/.test(out) && /[a-z]/.test(out) && /\d/.test(out)) return out;
  }
};

module.exports = { assertPasswordPolicy, generateTemporaryPassword };
