export class InMemoryRepository {
  constructor() {
    this.store = new Map();
  }

  create(input) {
    throw new Error("Not implemented");
  }

  findById(id) {
    throw new Error("Not implemented");
  }

  update(id, patch) {
    throw new Error("Not implemented");
  }

  delete(id) {
    throw new Error("Not implemented");
  }

  list() {
    throw new Error("Not implemented");
  }
}
