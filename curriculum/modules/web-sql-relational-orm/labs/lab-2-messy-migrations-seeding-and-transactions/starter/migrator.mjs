export class MigrationRunner {
  constructor(initialState = {}) {
    this.state = structuredClone(initialState);
    this.applied = new Set();
  }

  runMigrations(migrations) {
    throw new Error("Not implemented");
  }

  seedIdempotent(tableName, rows, uniqueKey = "id") {
    throw new Error("Not implemented");
  }
}
