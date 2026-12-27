import { AppError } from "./errors.mjs";

export class TaskService {
  constructor() {
    this.tasks = [];
  }

  create(input) {
    throw new Error("Not implemented");
  }

  list(filter = {}) {
    throw new Error("Not implemented");
  }

  updateStatus(id, nextStatus) {
    throw new Error("Not implemented");
  }
}
