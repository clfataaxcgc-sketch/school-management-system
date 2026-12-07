import crypto from "crypto";

// Generates a random temporary password for accounts an admin creates on someone else's behalf.
// 14 characters from crypto.randomInt (never Math.random), always containing an upper-case letter,
// a lower-case letter, a digit and a symbol, without look-alike characters (0/O, 1/l/I).
// It is emailed to the user (see services/emailService.js); it is never logged, never stored in
// plaintext and never returned by the API.
const UPPER = "ABCDEFGHJKLMNPQRSTUVWXYZ";
const LOWER = "abcdefghijkmnopqrstuvwxyz";
const DIGIT = "23456789";
const SYMBOL = "!@#$%*+-?";
const ALL = UPPER + LOWER + DIGIT + SYMBOL;
const pick = (chars) => chars[crypto.randomInt(chars.length)];

const generateTempPassword = (length = 14) => {
  const chars = [pick(UPPER), pick(LOWER), pick(DIGIT), pick(SYMBOL)];
  while (chars.length < Math.max(length, 12)) chars.push(pick(ALL));
  for (let i = chars.length - 1; i > 0; i -= 1) {
    const j = crypto.randomInt(i + 1);
    [chars[i], chars[j]] = [chars[j], chars[i]];
  }
  return chars.join("");
};

// Generates a unique, human-readable code (studentId, employeeId, ...) by
// retrying with a fresh random suffix on the rare collision.
// The code only has to be unique inside one school, so we check with schoolId.
const generateUniqueCode = async (Model, field, prefix, schoolId) => {
  let code;
  let exists = true;
  let attempts = 0;
  while (exists && attempts < 10) {
    const random = Math.floor(1000 + Math.random() * 9000);
    code = `${prefix}${new Date().getFullYear()}${random}`;
    exists = await Model.exists({ schoolId, [field]: code });
    attempts += 1;
  }
  if (exists) throw new Error(`Could not generate a unique ${field} after multiple attempts`);
  return code;
};

export { generateTempPassword, generateUniqueCode };
