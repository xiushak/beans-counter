function beansHookPlan(config, type) {
  const { properties } = config;
  const script = properties.BUDGET_ENABLE_SCRIPT_SYNC === 'true' && typeof beansNativeScriptSync === 'function'
    ? beansNativeScriptSync : null;
  const ai = properties.BUDGET_ENABLE_AI_SYNC === 'true' && typeof beansNativeAiSync === 'function'
    ? beansNativeAiSync : null;
  const review = properties.BUDGET_ENABLE_REVIEW_RUN === 'true' && typeof beansNativeReviewRun === 'function'
    ? beansNativeReviewRun : null;

  switch (type) {
    case 'sync.script':
      if (script) return [['script', script]];
      break;
    case 'sync.ai':
      if (ai) return [['ai', ai]];
      break;
    case 'sync.both':
      if (script && ai) return [['script', script], ['ai', ai]];
      break;
    case 'review.run':
      if (review) return [['review', review]];
      break;
  }
  beansFailure('failed', 'The owner has not enabled the required importer or review hook.');
}

function beansValidRunCount(value) {
  return Number.isSafeInteger(value) && value >= 0 && value <= 1_000_000;
}

function beansValidateHookCounts(value, stage) {
  if (!value || !['added', 'skipped', 'reviewCount'].every((key) => beansValidRunCount(value[key])) ||
    (stage !== 'script' && value.added !== 0)) {
    throw new Error('The hook did not return a valid run summary.');
  }
  return { added: value.added, skipped: value.skipped, reviewCount: value.reviewCount };
}

function beansHookResult(value, type) {
  const stages = { 'sync.script': 'script', 'sync.ai': 'ai', 'sync.both': 'both', 'review.run': 'review' };
  if (!value || !beansOwn(stages, type) ||
    !['added', 'skipped', 'reviewCount'].every((key) => beansValidRunCount(value[key]))) return null;
  return { added: value.added, skipped: value.skipped, reviewCount: value.reviewCount,
    checkpoint: `${stages[type]}.completed` };
}

function beansUpdateHookReceipt(book, history, command, state, result) {
  const existing = beansFindReceipt(book, command);
  if (existing?.state !== 'started') beansFailure('conflict', 'Run receipt needs owner review.');
  beansWriteBundle(book, [beansUpdateCells(history, existing.row, 4, [
    new Date().toISOString(), command.envelope.actor, state, JSON.stringify(result),
  ])]);
}

function beansRunHook(config, book, history, command) {
  const { type, id } = command.envelope;
  const stages = beansHookPlan(config, type);
  let running = { added: 0, skipped: 0, reviewCount: 0, checkpoint: `${stages[0][0]}.started`, activeStage: stages[0][0] };

  // Reserve the operation durably before any user-provided importer can cause side effects.
  beansWriteBundle(book, [beansAppendRow(history, beansHistoryRow(command, 'started', running, null))]);
  if (beansFindReceipt(book, command)?.state !== 'started') {
    beansFailure('conflict', 'Run receipt could not be verified.');
  }

  for (const [stage, invoke] of stages) {
    if (running.activeStage !== stage) {
      running = { ...running, activeStage: stage };
      beansUpdateHookReceipt(book, history, command, 'started', running);
    }
    let stageCounts;
    try {
      stageCounts = beansValidateHookCounts(invoke({ operationId: id, stage }), stage);
    } catch {
      beansUpdateHookReceipt(book, history, command, 'failed', running);
      beansFailure('failed', 'The importer or review hook needs owner verification.');
    }
    running = {
      added: Math.min(1_000_000, running.added + stageCounts.added),
      skipped: Math.min(1_000_000, running.skipped + stageCounts.skipped),
      reviewCount: Math.min(1_000_000, running.reviewCount + stageCounts.reviewCount),
      checkpoint: `${stage}.completed`,
    };
    // In Run Both this checkpoint is durable before the AI hook starts.
    beansUpdateHookReceipt(book, history, command, 'started', running);
  }

  const result = beansHookResult(running, type);
  beansUpdateHookReceipt(book, history, command, 'completed', result);
  return result;
}
