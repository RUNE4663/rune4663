// Release-time config: no imports, so the migrator runs with only the prisma CLI present.
export default { schema: "prisma/schema.prisma", migrations: { path: "prisma/migrations" }, datasource: { url: process.env.DATABASE_URL } };
