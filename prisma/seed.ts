/**
 * Seeds a sample admin account.
 *
 * Run it with:  npx prisma db seed
 * (the "seed" and "db:seed" npm scripts do the same thing)
 *
 * Safe to run again: if the account already exists it is kept, made an admin
 * and given the documented password back.
 */
import { PrismaClient } from "@prisma/client";
import bcrypt from "bcryptjs";

const prisma = new PrismaClient();

const ADMIN_USERNAME = "admin";
const ADMIN_PASSWORD = "admin123";
const ADMIN_NAME = "Administrator";

async function main() {
  // Same hashing the login uses (src/lib/auth.ts -> hashPassword).
  const password = await bcrypt.hash(ADMIN_PASSWORD, 10);

  const existing = await prisma.user.findUnique({
    where: { username: ADMIN_USERNAME },
  });

  if (existing) {
    await prisma.user.update({
      where: { username: ADMIN_USERNAME },
      data: { name: ADMIN_NAME, role: "admin", password },
    });
    console.log(`Existing "${ADMIN_USERNAME}" account updated (password reset).`);
  } else {
    await prisma.user.create({
      data: {
        username: ADMIN_USERNAME,
        password,
        name: ADMIN_NAME,
        role: "admin",
      },
    });
    console.log(`Created the "${ADMIN_USERNAME}" account.`);
  }

  console.log(`  username: ${ADMIN_USERNAME}`);
  console.log(`  password: ${ADMIN_PASSWORD}`);
  console.log(`  role:     admin`);
}

main()
  .catch((error) => {
    console.error("Seeding failed:", error);
    process.exit(1);
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
