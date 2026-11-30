export class DuplicateActionError extends Error {
  readonly actionId: string;

  constructor(actionId: string) {
    super(`Action "${actionId}" is already registered`);
    this.name = 'DuplicateActionError';
    this.actionId = actionId;
  }
}

export class UnknownActionError extends Error {
  readonly actionId: string;

  constructor(actionId: string) {
    super(`Unknown action "${actionId}"`);
    this.name = 'UnknownActionError';
    this.actionId = actionId;
  }
}

export class InvalidActionSchemaError extends Error {
  readonly actionId: string;

  constructor(actionId: string, reason: string) {
    super(`Invalid action schema "${actionId}": ${reason}`);
    this.name = 'InvalidActionSchemaError';
    this.actionId = actionId;
  }
}
