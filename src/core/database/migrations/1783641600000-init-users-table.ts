import { MigrationInterface, QueryRunner } from 'typeorm';

export class InitUsersTable1783641600000 implements MigrationInterface {
  name = 'InitUsersTable1783641600000';

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(
      `CREATE TYPE "user_role_enum" AS ENUM('ADMIN', 'LANDLORD', 'TENANT')`,
    );
    await queryRunner.query(
      `CREATE TYPE "user_status_enum" AS ENUM('ACTIVE', 'BLOCKED', 'DELETED', 'PENDING_VERIFICATION')`,
    );
    await queryRunner.query(
      `CREATE TYPE "subscription_plan_enum" AS ENUM('FREE', 'SOLO', 'PLUS', 'PRO')`,
    );
    await queryRunner.query(`
      CREATE TABLE "users" (
        "id" uuid NOT NULL DEFAULT gen_random_uuid(),
        "keycloakSub" character varying NOT NULL,
        "email" character varying NOT NULL,
        "name" character varying,
        "role" "user_role_enum" NOT NULL,
        "status" "user_status_enum" NOT NULL DEFAULT 'ACTIVE',
        "language" character varying NOT NULL DEFAULT 'en',
        "defaultCurrency" character(3) NOT NULL DEFAULT 'EUR',
        "country" character varying,
        "timezone" character varying,
        "subscriptionPlan" "subscription_plan_enum" NOT NULL DEFAULT 'FREE',
        "lastLoginAt" TIMESTAMP WITH TIME ZONE,
        "createdAt" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(),
        "updatedAt" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(),
        "deletedAt" TIMESTAMP WITH TIME ZONE,
        CONSTRAINT "UQ_users_keycloakSub" UNIQUE ("keycloakSub"),
        CONSTRAINT "UQ_users_email" UNIQUE ("email"),
        CONSTRAINT "PK_users_id" PRIMARY KEY ("id")
      )
    `);
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`DROP TABLE "users"`);
    await queryRunner.query(`DROP TYPE "subscription_plan_enum"`);
    await queryRunner.query(`DROP TYPE "user_status_enum"`);
    await queryRunner.query(`DROP TYPE "user_role_enum"`);
  }
}
