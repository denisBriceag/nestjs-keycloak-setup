import dataSource from './data-source';

async function main() {
  const mode = process.argv[2] ?? 'run';

  if (mode !== 'run' && mode !== 'revert') {
    throw new Error(`Unknown mode "${mode}" — use "run" or "revert"`);
  }

  await dataSource.initialize();

  try {
    if (mode === 'revert') {
      await dataSource.undoLastMigration();

      console.log('Reverted last migration');
    } else {
      const executed = await dataSource.runMigrations();

      if (executed.length === 0) {
        console.log('No pending migrations');
      } else {
        for (const migration of executed) {
          console.log(
            `Migration ${migration.name} has been executed successfully`,
          );
        }
      }
    }
  } finally {
    await dataSource.destroy();
  }
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
