export class RelationalStore {
  constructor() {
    this.users = new Map();
    this.tasks = new Map();
  }

  createUser({ id, name, email }) {
    throw new Error("Not implemented");
  }

  createTask({ id, userId, title, status = "todo" }) {
    throw new Error("Not implemented");
  }

  deleteUser(userId) {
    throw new Error("Not implemented");
  }

  listTasksWithOwner() {
    throw new Error("Not implemented");
  }
}
