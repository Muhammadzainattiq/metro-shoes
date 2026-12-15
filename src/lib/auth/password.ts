import bcrypt from "bcryptjs";

/** Passwords are stored only as bcrypt hashes (cost 11) – A2. */
export const hashPassword = (plain: string) => bcrypt.hash(plain, 11);
export const verifyPassword = (plain: string, hash: string) => bcrypt.compare(plain, hash);
export const hashPasswordSync = (plain: string) => bcrypt.hashSync(plain, 11);
